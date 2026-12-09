import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "#/db";
import { billingCreditOrder } from "#/db/schema";
import {
  buildBillingEnvironmentScopedId,
  resolveStripeBillingIdentity,
  type BillingEnvironment,
} from "./billing-environment";
import {
  fulfillPaidOrder,
  fulfillPaidPaymentIntent,
  verifyPaidOrder,
  verifyPaidPaymentIntent,
  type PaidCheckout,
  type PaidPaymentIntent,
  type PaymentOrder,
} from "./payment-order";
import { readCurrentSession } from "./session.server";

/** Create before contacting Stripe. The target is immutable; a callback must
 * never choose its ledger by whichever runtime switch happens to be enabled.
 * Native ownership has a separate default-off release gate and accepted P6
 * evidence. Existing test/live wallets continue to work meanwhile. */
export async function createCreditOrder(input: {
  userId: string;
  environment: BillingEnvironment;
  amountMicroUsd: number;
  chargeAmountCents: number;
  stripeCustomerId: string;
  source?: "checkout" | "auto_top_up";
  sourceIdempotencyKey?: string | null;
}) {
  if (
    !Number.isSafeInteger(input.amountMicroUsd) ||
    input.amountMicroUsd <= 0 ||
    !Number.isSafeInteger(input.chargeAmountCents) ||
    input.chargeAmountCents <= 0
  ) {
    throw new Error("invalid_payment_order_amount");
  }
  const { readManagedNativeCheckoutConfig } =
    await import("./managed-native-checkout-config.server");
  const checkoutConfig = readManagedNativeCheckoutConfig(input.environment);
  let target: Pick<
    PaymentOrder,
    "authority" | "coreUserId" | "coreInstanceId" | "coreRedemptionCode"
  > = {
    authority: "wheelrouter",
    coreUserId: null,
    coreInstanceId: null,
    coreRedemptionCode: null,
  };
  if (checkoutConfig.enabled) {
    const config = checkoutConfig.core;
    const { ensureManagedCoreAccount } =
      await import("./sub2api-managed-account.server");
    const { createNativePaymentCode } =
      await import("./sub2api-payment.server");
    const account = await ensureManagedCoreAccount(input.userId, config);
    target = {
      authority: "sub2api",
      coreUserId: account.coreUserId,
      coreInstanceId: config.instanceId,
      coreRedemptionCode: createNativePaymentCode(),
    };
  }
  const source = input.source ?? "checkout";
  const sourceIdempotencyKey = input.sourceIdempotencyKey ?? null;
  const [order] = await db
    .insert(billingCreditOrder)
    .values({
      ...input,
      source,
      sourceIdempotencyKey,
      id: randomUUID(),
      ...target,
    })
    .onConflictDoNothing()
    .returning();
  if (order) return order;
  if (!sourceIdempotencyKey) throw new Error("payment_order_create_conflict");
  const [existing] = await db
    .select()
    .from(billingCreditOrder)
    .where(
      and(
        eq(billingCreditOrder.environment, input.environment),
        eq(billingCreditOrder.source, source),
        eq(billingCreditOrder.sourceIdempotencyKey, sourceIdempotencyKey),
      ),
    )
    .limit(1);
  if (
    !existing ||
    existing.userId !== input.userId ||
    existing.amountMicroUsd !== input.amountMicroUsd ||
    existing.chargeAmountCents !== input.chargeAmountCents ||
    existing.stripeCustomerId !== input.stripeCustomerId
  ) {
    throw new Error("payment_order_idempotency_mismatch");
  }
  return existing;
}

/** Reuse an unresolved off-session order before opening a new charge attempt.
 * This is the durable gate across cooldown buckets: an HTTP response can be
 * lost after Stripe accepts a PaymentIntent, so elapsed wall time alone must
 * never authorize a second debit. */
export async function getOrCreateAutoTopUpOrder(input: {
  userId: string;
  environment: BillingEnvironment;
  amountMicroUsd: number;
  chargeAmountCents: number;
  stripeCustomerId: string;
  sourceIdempotencyKey: string;
}) {
  const [open] = await db
    .select()
    .from(billingCreditOrder)
    .where(
      and(
        eq(billingCreditOrder.userId, input.userId),
        eq(billingCreditOrder.environment, input.environment),
        eq(billingCreditOrder.source, "auto_top_up"),
        eq(billingCreditOrder.stripeCustomerId, input.stripeCustomerId),
        inArray(billingCreditOrder.status, [
          "pending_payment",
          "pending_credit",
        ]),
      ),
    )
    .orderBy(desc(billingCreditOrder.createdAt), desc(billingCreditOrder.id))
    .limit(1);
  if (open) return open;
  return createCreditOrder({ ...input, source: "auto_top_up" });
}

export async function attachOrderCheckout(orderId: string, sessionId: string) {
  const [attached] = await db
    .update(billingCreditOrder)
    .set({ stripeCheckoutSessionId: sessionId, updatedAt: new Date() })
    .where(
      and(
        eq(billingCreditOrder.id, orderId),
        sql`(${billingCreditOrder.stripeCheckoutSessionId} is null or ${billingCreditOrder.stripeCheckoutSessionId} = ${sessionId})`,
      ),
    )
    .returning({ id: billingCreditOrder.id });
  // A guarded no-op is not an attachment; never report it as successful.
  if (!attached) throw new Error("payment_order_attachment_conflict");
}

export async function attachOrderPaymentIntent(
  orderId: string,
  paymentIntentId: string,
) {
  const [attached] = await db
    .update(billingCreditOrder)
    .set({ stripePaymentIntentId: paymentIntentId, updatedAt: new Date() })
    .where(
      and(
        eq(billingCreditOrder.id, orderId),
        sql`(${billingCreditOrder.stripePaymentIntentId} is null or ${billingCreditOrder.stripePaymentIntentId} = ${paymentIntentId})`,
      ),
    )
    .returning({ id: billingCreditOrder.id });
  if (!attached) throw new Error("payment_order_attachment_conflict");
}

export async function markPaymentOrderFailed(
  orderId: string,
  errorCode: string,
) {
  await db
    .update(billingCreditOrder)
    .set({
      status: "payment_failed",
      lastErrorCode: errorCode,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(billingCreditOrder.id, orderId),
        ne(billingCreditOrder.status, "credited"),
      ),
    );
}

export type PaymentStripeRefs = {
  stripeInvoiceId: string | null;
  stripePaymentIntentId: string | null;
  stripeReceiptUrl: string | null;
  stripeChargeId?: string | null;
};

/** False means a historical Checkout with no order metadata, preserving the
 * existing ledger path. Unknown new order ids fail closed, never fall back. */
export async function fulfillCheckoutOrder(
  checkout: PaidCheckout,
  refs: PaymentStripeRefs,
): Promise<boolean> {
  const id = checkout.metadata?.wheelrouterOrderId;
  if (!id) {
    const [tracked] = await db
      .select({ id: billingCreditOrder.id })
      .from(billingCreditOrder)
      .where(
        and(
          eq(
            billingCreditOrder.environment,
            checkout.livemode ? "live" : "test",
          ),
          eq(billingCreditOrder.stripeCheckoutSessionId, checkout.id),
        ),
      )
      .limit(1);
    if (tracked) throw new Error("payment_order_metadata_missing");
    return false;
  }
  const [order] = await db
    .select()
    .from(billingCreditOrder)
    .where(eq(billingCreditOrder.id, id))
    .limit(1);
  if (!order) throw new Error("payment_order_not_found");
  await fulfillPaidOrder(order, checkout, {
    async acceptPayment() {
      await db.transaction(async (tx) => {
        const [current] = await tx
          .select()
          .from(billingCreditOrder)
          .where(eq(billingCreditOrder.id, id))
          .for("update");
        if (!current) throw new Error("payment_order_not_found");
        verifyPaidOrder(current, checkout);
        if (current.status === "credited") return;
        await tx
          .update(billingCreditOrder)
          .set({
            status: "pending_credit",
            stripeCheckoutSessionId: checkout.id,
            stripePaymentIntentId: refs.stripePaymentIntentId,
            stripeChargeId: refs.stripeChargeId ?? null,
            receiptUrl: refs.stripeReceiptUrl,
            paidAt: sql`coalesce(${billingCreditOrder.paidAt}, now())`,
            updatedAt: new Date(),
          })
          .where(eq(billingCreditOrder.id, id));
      });
    },
    async grant(target) {
      if (target.authority === "sub2api") {
        const { grantSub2ApiPaymentCredit } =
          await import("./sub2api-payment.server");
        await grantSub2ApiPaymentCredit(target);
        return; // No WheelRouter wallet grant for a native-authority order.
      }
      const { grantCredits } = await import("./credits.server");
      await grantCredits({
        amountMicroUsd: target.amountMicroUsd,
        billingEnvironment: target.environment,
        description: `Stripe credit top-up ${checkout.id}`,
        externalId: buildBillingEnvironmentScopedId(
          target.environment,
          `checkout:${checkout.id}`,
        ),
        stripeCheckoutSessionId: checkout.id,
        stripeInvoiceId: refs.stripeInvoiceId,
        stripePaymentIntentId: refs.stripePaymentIntentId,
        stripeReceiptUrl: refs.stripeReceiptUrl,
        userId: target.userId,
      });
    },
    async markCredited() {
      await db
        .update(billingCreditOrder)
        .set({
          status: "credited",
          lastErrorCode: null,
          creditedAt: sql`coalesce(${billingCreditOrder.creditedAt}, now())`,
          updatedAt: new Date(),
        })
        .where(eq(billingCreditOrder.id, id));
    },
    async markPending() {
      await db
        .update(billingCreditOrder)
        .set({
          lastErrorCode: "credit_delivery_pending",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(billingCreditOrder.id, id),
            ne(billingCreditOrder.status, "credited"),
          ),
        );
    },
  });
  return true;
}

export async function fulfillPaymentIntentOrder(
  paymentIntent: PaidPaymentIntent,
  refs: Pick<PaymentStripeRefs, "stripeChargeId" | "stripeReceiptUrl">,
): Promise<boolean> {
  const id = paymentIntent.metadata?.wheelrouterOrderId;
  if (!id || paymentIntent.metadata?.purpose !== "auto_top_up") return false;
  const [order] = await db
    .select()
    .from(billingCreditOrder)
    .where(eq(billingCreditOrder.id, id))
    .limit(1);
  if (!order) throw new Error("payment_order_not_found");
  if (order.source !== "auto_top_up")
    throw new Error("payment_order_source_mismatch");
  await fulfillPaidPaymentIntent(order, paymentIntent, {
    async acceptPayment() {
      await db.transaction(async (tx) => {
        const [current] = await tx
          .select()
          .from(billingCreditOrder)
          .where(eq(billingCreditOrder.id, id))
          .for("update");
        if (!current) throw new Error("payment_order_not_found");
        verifyPaidPaymentIntent(current, paymentIntent);
        if (current.status === "credited") return;
        await tx
          .update(billingCreditOrder)
          .set({
            status: "pending_credit",
            stripePaymentIntentId: paymentIntent.id,
            stripeChargeId: refs.stripeChargeId ?? null,
            receiptUrl: refs.stripeReceiptUrl,
            paidAt: sql`coalesce(${billingCreditOrder.paidAt}, now())`,
            updatedAt: new Date(),
          })
          .where(eq(billingCreditOrder.id, id));
      });
    },
    async grant(target) {
      if (target.authority === "sub2api") {
        const { grantSub2ApiPaymentCredit } =
          await import("./sub2api-payment.server");
        await grantSub2ApiPaymentCredit(target);
        return;
      }
      const { grantCredits } = await import("./credits.server");
      await grantCredits({
        amountMicroUsd: target.amountMicroUsd,
        billingEnvironment: target.environment,
        description: `Stripe auto top-up ${paymentIntent.id}`,
        externalId: buildBillingEnvironmentScopedId(
          target.environment,
          `auto_top_up:${paymentIntent.id}`,
        ),
        stripePaymentIntentId: paymentIntent.id,
        stripeReceiptUrl: refs.stripeReceiptUrl,
        userId: target.userId,
      });
    },
    async markCredited() {
      await db
        .update(billingCreditOrder)
        .set({
          status: "credited",
          lastErrorCode: null,
          creditedAt: sql`coalesce(${billingCreditOrder.creditedAt}, now())`,
          updatedAt: new Date(),
        })
        .where(eq(billingCreditOrder.id, id));
    },
    async markPending() {
      await db
        .update(billingCreditOrder)
        .set({
          lastErrorCode: "credit_delivery_pending",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(billingCreditOrder.id, id),
            ne(billingCreditOrder.status, "credited"),
          ),
        );
    },
  });
  return true;
}

/** Operator/worker recovery of already verified native payments. It cannot
 * create a Stripe charge or turn an unpaid order into paid. Never replace the
 * persisted private code when the network outcome is unknown. */
export async function retryPendingNativeCreditOrders(limit = 50) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    throw new Error("invalid_reconciliation_batch");
  const { readManagedCoreConfig } =
    await import("./sub2api-managed-client.server");
  const config = readManagedCoreConfig();
  if (!config) throw new Error("managed_core_disabled");
  const orders = await db
    .select()
    .from(billingCreditOrder)
    .where(
      and(
        eq(billingCreditOrder.authority, "sub2api"),
        eq(billingCreditOrder.coreInstanceId, config.instanceId),
        eq(billingCreditOrder.environment, config.environment),
        eq(billingCreditOrder.status, "pending_credit"),
        sql`${billingCreditOrder.paidAt} is not null`,
        sql`(${billingCreditOrder.stripeCheckoutSessionId} is not null or ${billingCreditOrder.stripePaymentIntentId} is not null)`,
      ),
    )
    .orderBy(billingCreditOrder.updatedAt, billingCreditOrder.id)
    .limit(limit);
  const { grantSub2ApiPaymentCredit } =
    await import("./sub2api-payment.server");
  const result = { checked: orders.length, credited: 0, pending: 0 };
  for (const order of orders) {
    // Rotate failed work behind older entries, so one broken receipt cannot
    // starve an entire recovery batch. A racing webhook uses the same code.
    await db
      .update(billingCreditOrder)
      .set({ updatedAt: new Date() })
      .where(eq(billingCreditOrder.id, order.id));
    try {
      await grantSub2ApiPaymentCredit(order);
      await db
        .update(billingCreditOrder)
        .set({
          status: "credited",
          lastErrorCode: null,
          creditedAt: sql`coalesce(${billingCreditOrder.creditedAt}, now())`,
          updatedAt: new Date(),
        })
        .where(eq(billingCreditOrder.id, order.id));
      result.credited++;
    } catch {
      await db
        .update(billingCreditOrder)
        .set({
          lastErrorCode: "credit_delivery_pending",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(billingCreditOrder.id, order.id),
            ne(billingCreditOrder.status, "credited"),
          ),
        );
      result.pending++;
    }
  }
  return result;
}

export type PublicCreditOrder = Pick<
  PaymentOrder,
  "id" | "environment" | "amountMicroUsd" | "chargeAmountCents" | "status"
> & {
  createdAt: string;
  paidAt: string | null;
  creditedAt: string | null;
};

export async function listCurrentUserCreditOrders(): Promise<
  PublicCreditOrder[]
> {
  const session = await readCurrentSession();
  if (!session) throw new Response("Unauthorized", { status: 401 });
  const identity = resolveStripeBillingIdentity({
    environment: process.env.BILLING_ENVIRONMENT,
    secretKey: process.env.STRIPE_SECRET_KEY,
  });
  if (!identity) return [];
  const orders = await db
    .select({
      id: billingCreditOrder.id,
      environment: billingCreditOrder.environment,
      amountMicroUsd: billingCreditOrder.amountMicroUsd,
      chargeAmountCents: billingCreditOrder.chargeAmountCents,
      status: billingCreditOrder.status,
      createdAt: billingCreditOrder.createdAt,
      paidAt: billingCreditOrder.paidAt,
      creditedAt: billingCreditOrder.creditedAt,
    })
    .from(billingCreditOrder)
    .where(
      and(
        eq(billingCreditOrder.userId, session.user.id),
        eq(billingCreditOrder.environment, identity.environment),
      ),
    )
    .orderBy(desc(billingCreditOrder.createdAt), desc(billingCreditOrder.id))
    .limit(10);
  return orders.map((order) => ({
    ...order,
    createdAt: order.createdAt.toISOString(),
    paidAt: order.paidAt?.toISOString() ?? null,
    creditedAt: order.creditedAt?.toISOString() ?? null,
  }));
}
