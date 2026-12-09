import { randomUUID } from "node:crypto";
import { and, eq, ne, sql, type SQL } from "drizzle-orm";
import { db } from "#/db";
import {
  billingCreditAdjustment,
  billingCreditOrder,
  sub2apiManagedAccount,
} from "#/db/schema";
import type { BillingEnvironment } from "./billing-environment";
import {
  calculateAdjustmentCreditMicroUsd,
  planManagedDebit,
  planManagedDisputeReversal,
} from "./payment-adjustment";
import {
  createManagedCoreClient,
  readManagedCoreConfig,
} from "./sub2api-managed-client.server";

type StripeAdjustmentInput = {
  action: "debit" | "reverse";
  adjustmentAmountCents: number;
  billingEnvironment: BillingEnvironment;
  kind: "refund" | "dispute";
  stripeAdjustmentId: string;
  stripeChargeId?: string | null;
  stripeCustomerId?: string | null;
  stripeEventId: string;
  stripeOrderId?: string | null;
  stripePaymentIntentId?: string | null;
};

function requireStripeId(value: string, field: string) {
  if (!value || value.length > 255 || /[\r\n]/.test(value)) {
    throw new Error(`invalid_${field}`);
  }
}

async function findBoundOrder(input: StripeAdjustmentInput) {
  const candidates = new Map<string, typeof billingCreditOrder.$inferSelect>();
  const selectors: SQL[] = [];
  if (input.stripeOrderId)
    selectors.push(eq(billingCreditOrder.id, input.stripeOrderId));
  if (input.stripePaymentIntentId)
    selectors.push(
      eq(billingCreditOrder.stripePaymentIntentId, input.stripePaymentIntentId),
    );
  if (input.stripeChargeId)
    selectors.push(eq(billingCreditOrder.stripeChargeId, input.stripeChargeId));
  for (const selector of selectors) {
    const [order] = await db
      .select()
      .from(billingCreditOrder)
      .where(
        and(
          eq(billingCreditOrder.environment, input.billingEnvironment),
          selector,
        ),
      )
      .limit(1);
    if (order) candidates.set(order.id, order);
  }
  if (candidates.size === 0) return null;
  if (candidates.size !== 1)
    throw new Error("payment_adjustment_order_mismatch");
  const order = [...candidates.values()][0];
  if (
    !order ||
    order.status !== "credited" ||
    (input.stripeCustomerId &&
      order.stripeCustomerId !== input.stripeCustomerId) ||
    (order.stripePaymentIntentId &&
      input.stripePaymentIntentId &&
      order.stripePaymentIntentId !== input.stripePaymentIntentId) ||
    (order.stripeChargeId &&
      input.stripeChargeId &&
      order.stripeChargeId !== input.stripeChargeId)
  ) {
    throw new Error("payment_adjustment_order_mismatch");
  }
  await db
    .update(billingCreditOrder)
    .set({
      stripePaymentIntentId:
        input.stripePaymentIntentId ?? order.stripePaymentIntentId,
      stripeChargeId: input.stripeChargeId ?? order.stripeChargeId,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(billingCreditOrder.id, order.id),
        input.stripePaymentIntentId
          ? sql`(${billingCreditOrder.stripePaymentIntentId} is null or ${billingCreditOrder.stripePaymentIntentId} = ${input.stripePaymentIntentId})`
          : sql`true`,
        input.stripeChargeId
          ? sql`(${billingCreditOrder.stripeChargeId} is null or ${billingCreditOrder.stripeChargeId} = ${input.stripeChargeId})`
          : sql`true`,
      ),
    );
  return order;
}

/** Handles a signed Stripe refund/dispute against its immutable credit order.
 * Returns false for historical/non-native payments so the legacy wallet path
 * can handle them. Native calls happen under a row lock; after a crash, the
 * uniquely noted native balance history proves whether the call committed. */
export async function reconcileManagedStripeAdjustment(
  input: StripeAdjustmentInput,
) {
  requireStripeId(input.stripeAdjustmentId, "stripe_adjustment_id");
  requireStripeId(input.stripeEventId, "stripe_event_id");
  if (input.action === "reverse" && input.kind !== "dispute") {
    throw new Error("refund_reversal_not_supported");
  }
  const order = await findBoundOrder(input);
  if (!order || order.authority !== "sub2api")
    return { handled: false as const };
  if (!order.coreUserId || !order.coreInstanceId)
    throw new Error("payment_adjustment_target_missing");
  const coreUserId = order.coreUserId;
  const requestedCreditMicroUsd = calculateAdjustmentCreditMicroUsd({
    adjustmentAmountCents: input.adjustmentAmountCents,
    orderChargeAmountCents: order.chargeAmountCents,
    orderCreditMicroUsd: order.amountMicroUsd,
  });
  const config = readManagedCoreConfig();
  if (
    !config ||
    config.environment !== order.environment ||
    config.instanceId !== order.coreInstanceId
  ) {
    throw new Error("payment_adjustment_target_mismatch");
  }
  const [account] = await db
    .select()
    .from(sub2apiManagedAccount)
    .where(
      and(
        eq(sub2apiManagedAccount.userId, order.userId),
        eq(sub2apiManagedAccount.environment, order.environment),
        eq(sub2apiManagedAccount.instanceId, order.coreInstanceId),
        eq(sub2apiManagedAccount.coreUserId, order.coreUserId),
      ),
    )
    .limit(1);
  if (!account) throw new Error("payment_adjustment_account_missing");

  await db
    .insert(billingCreditAdjustment)
    .values({
      id: randomUUID(),
      orderId: order.id,
      environment: order.environment,
      kind: input.kind,
      stripeAdjustmentId: input.stripeAdjustmentId,
      lastStripeEventId: input.stripeEventId,
      requestedCreditMicroUsd,
    })
    .onConflictDoNothing({
      target: [
        billingCreditAdjustment.environment,
        billingCreditAdjustment.kind,
        billingCreditAdjustment.stripeAdjustmentId,
      ],
    });

  return db.transaction(async (tx) => {
    const [adjustment] = await tx
      .select()
      .from(billingCreditAdjustment)
      .where(
        and(
          eq(billingCreditAdjustment.environment, order.environment),
          eq(billingCreditAdjustment.kind, input.kind),
          eq(
            billingCreditAdjustment.stripeAdjustmentId,
            input.stripeAdjustmentId,
          ),
        ),
      )
      .for("update")
      .limit(1);
    if (
      !adjustment ||
      adjustment.orderId !== order.id ||
      adjustment.requestedCreditMicroUsd !== requestedCreditMicroUsd
    ) {
      throw new Error("payment_adjustment_replay_mismatch");
    }
    const client = createManagedCoreClient(config);
    if (input.action === "reverse") {
      if (adjustment.status === "reversed")
        return { handled: true as const, status: "reversed" as const };
      const restoreMicroUsd = planManagedDisputeReversal({
        appliedMicroUsd: adjustment.appliedCreditMicroUsd,
        alreadyReversedMicroUsd: adjustment.reversedCreditMicroUsd,
      });
      if (restoreMicroUsd > 0) {
        await client.adjustBalance({
          amountMicroUsd: restoreMicroUsd,
          idempotencyKey: `wradj:reverse:${adjustment.id}:${adjustment.reversedCreditMicroUsd}`,
          notes: `WheelRouter dispute reversal ${adjustment.stripeAdjustmentId} offset ${adjustment.reversedCreditMicroUsd}`,
          operation: "add",
          userId: coreUserId,
        });
      }
      await tx
        .update(billingCreditAdjustment)
        .set({
          lastStripeEventId: input.stripeEventId,
          lastErrorCode: null,
          outstandingDebtMicroUsd: 0,
          reversedCreditMicroUsd: adjustment.appliedCreditMicroUsd,
          reversedAt: new Date(),
          status: "reversed",
          updatedAt: new Date(),
        })
        .where(eq(billingCreditAdjustment.id, adjustment.id));
      return { handled: true as const, status: "reversed" as const };
    }
    // A late created event must not re-open a dispute that was already won.
    if (adjustment.status === "reversed")
      return { handled: true as const, status: "reversed" as const };
    const [{ activeRequested }] = await tx
      .select({
        activeRequested: sql<number>`coalesce(sum(${billingCreditAdjustment.requestedCreditMicroUsd}), 0)`,
      })
      .from(billingCreditAdjustment)
      .where(
        and(
          eq(billingCreditAdjustment.orderId, order.id),
          ne(billingCreditAdjustment.status, "reversed"),
          ne(billingCreditAdjustment.id, adjustment.id),
        ),
      );
    if (
      Number(activeRequested) + requestedCreditMicroUsd >
      order.amountMicroUsd
    ) {
      throw new Error("payment_adjustments_exceed_order");
    }
    const native = await client.getUser(coreUserId, account.coreEmail);
    const availableBalanceMicroUsd = Math.max(
      0,
      Math.round(native.balance * 1_000_000),
    );
    if (!Number.isSafeInteger(availableBalanceMicroUsd))
      throw new Error("managed_core_balance_invalid");
    const plan = planManagedDebit({
      alreadyAppliedMicroUsd: adjustment.appliedCreditMicroUsd,
      availableBalanceMicroUsd,
      requestedMicroUsd: requestedCreditMicroUsd,
    });
    if (plan.applyMicroUsd > 0) {
      await client.adjustBalance({
        amountMicroUsd: plan.applyMicroUsd,
        idempotencyKey: `wradj:debit:${adjustment.id}:${adjustment.appliedCreditMicroUsd}`,
        notes: `WheelRouter ${input.kind} ${adjustment.stripeAdjustmentId} offset ${adjustment.appliedCreditMicroUsd}`,
        operation: "subtract",
        userId: coreUserId,
      });
    }
    await tx
      .update(billingCreditAdjustment)
      .set({
        appliedAt:
          plan.appliedAfterMicroUsd > 0
            ? sql`coalesce(${billingCreditAdjustment.appliedAt}, now())`
            : adjustment.appliedAt,
        appliedCreditMicroUsd: plan.appliedAfterMicroUsd,
        lastStripeEventId: input.stripeEventId,
        lastErrorCode: null,
        outstandingDebtMicroUsd: plan.outstandingDebtAfterMicroUsd,
        status: plan.status,
        updatedAt: new Date(),
      })
      .where(eq(billingCreditAdjustment.id, adjustment.id));
    return {
      handled: true as const,
      status: plan.status,
      outstandingDebtMicroUsd: plan.outstandingDebtAfterMicroUsd,
    };
  });
}

export async function assertNoManagedCoreDebt(input: {
  environment: BillingEnvironment;
  instanceId: string;
  userId: string;
}) {
  const { debtMicroUsd, pendingCount } = await getManagedCoreDebtState(input);
  if (debtMicroUsd > 0 || pendingCount > 0)
    throw new Error("managed_core_account_debt");
}

export async function getManagedCoreDebtState(input: {
  environment: BillingEnvironment;
  instanceId: string;
  userId: string;
}) {
  const [{ debt, pending }] = await db
    .select({
      debt: sql<number>`coalesce(sum(${billingCreditAdjustment.outstandingDebtMicroUsd}), 0)`,
      pending: sql<number>`count(*) filter (where ${billingCreditAdjustment.status} = 'pending')`,
    })
    .from(billingCreditAdjustment)
    .innerJoin(
      billingCreditOrder,
      eq(billingCreditOrder.id, billingCreditAdjustment.orderId),
    )
    .where(
      and(
        eq(billingCreditOrder.userId, input.userId),
        eq(billingCreditOrder.environment, input.environment),
        eq(billingCreditOrder.coreInstanceId, input.instanceId),
        ne(billingCreditAdjustment.status, "reversed"),
      ),
    );
  return { debtMicroUsd: Number(debt), pendingCount: Number(pending) };
}
