import { assertBillingPurchasesEnabled, billingPurchasesEnabled } from "#/lib/billing-purchase-policy.server";
import { randomUUID } from "node:crypto";

import { and, desc, eq, gte, sql } from "drizzle-orm";
import Stripe from "stripe";

import { db } from "#/db";
import {
  billingCreditOrder,
  billingCustomer,
  creditLedger,
  creditWallet,
  stripeWebhookEvent,
} from "#/db/schema";
import {
  DEFAULT_CREDIT_TOPUP_USD,
  getCreditTopUpMicroUsd,
  getStripeTopUpUnitAmountCents,
  resolveCreditTopUpAmountUsd,
} from "#/lib/billing-config";
import { stripeMinorUnitsToMicroUsd } from "#/lib/billing-money";
import {
  assertStripeObjectEnvironment,
  buildBillingEnvironmentScopedId,
  requireStripeAdjustmentUserId,
  resolveStripeBillingIdentity,
  type BillingEnvironment,
  type StripeBillingIdentity,
} from "#/lib/billing-environment";
import { getBillingStatusReadiness } from "#/lib/billing-readiness";
import { buildHostedPaymentMethodSetupParams } from "#/lib/credits-checkout";
import {
  decideAutoTopUp,
  nextAutoTopUpCooldownUntil,
  type AutoTopUpSkipReason,
} from "#/lib/credit-alert";
import { buildStripeLedgerExternalId } from "#/lib/credit-ledger";
import {
  assertOffSessionAutoTopUpWalletBounds,
  readOffSessionAutoTopUpConfig,
} from "#/lib/off-session-auto-top-up-config.server";
import { API_ERROR_CODES, apiErrorResponse } from "#/lib/http-json";
import { authenticateApiRequest, openAIError } from "#/lib/openai-compatible";
import { resolvePublicAppUrl } from "#/lib/public-app-url";
import { readCurrentSession } from "#/lib/session.server";
import {
  claimStripeWebhookEvent,
  STRIPE_WEBHOOK_EVENT_STATUS,
  STRIPE_WEBHOOK_PROCESSING_LEASE_SECONDS,
  STRIPE_WEBHOOK_RETRY_AFTER_SECONDS,
} from "#/lib/stripe-webhook-event";

function getStripeBillingContext() {
  const key = process.env.STRIPE_SECRET_KEY;
  const identity = resolveStripeBillingIdentity({
    environment: process.env.BILLING_ENVIRONMENT,
    secretKey: key,
  });
  if (!identity || !key) {
    return null;
  }
  return {
    identity,
    stripe: new Stripe(key, { httpClient: Stripe.createFetchHttpClient() }),
  };
}

export function createBillingCheckoutLinks() {
  return {
    alerts:
      "/api/billing/alerts?severity=warning&follow_up=true&limit=50&offset=0",
    auto_top_up_attempt: "/api/billing/auto-top-up/attempt",
    billing_console: "/billing",
    checkout: "/api/billing/checkout",
    export_csv: "/api/billing/export?format=csv&type=all",
    export_json: "/api/billing/export?format=json&type=all",
    guardrails: "/api/billing/guardrails",
    investigation:
      "/api/billing/investigation?severity=all&escalation=follow_up&limit=10",
    ledger: "/api/billing/ledger?type=all&limit=50&offset=0",
    payment_method_setup: "/api/billing/payment-method/setup",
    receipts: "/api/billing/receipts?limit=50&offset=0",
    settings: "/api/billing/settings",
    status: "/api/billing/status",
    support_report:
      "/api/billing/investigation?severity=all&escalation=follow_up&limit=10&format=markdown&receipt_evidence_status=all&receipt_support_action=all",
  };
}

function createBillingStatusLinks() {
  return {
    ...createBillingCheckoutLinks(),
    self: "/api/billing/status",
  };
}

type BillingStatusActor = {
  apiKeyId: string | null;
  authType: "management_key" | "session";
  userId: string;
};

export async function getBillingStatusForCurrentUser() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return getBillingStatusForUser({
    apiKeyId: null,
    authType: "session",
    userId: session.user.id,
  });
}

export async function getBillingStatusForRequest(request: Request) {
  const actor = await readBillingStatusActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  return getBillingStatusForUser(actor);
}

async function getBillingStatusForUser(actor: BillingStatusActor) {
  const [billing] = await db
    .select({
      status: billingCustomer.status,
      paymentMethodConfiguredAt: billingCustomer.paymentMethodConfiguredAt,
      stripeDefaultPaymentMethodId:
        billingCustomer.stripeDefaultPaymentMethodId,
      stripeCustomerId: billingCustomer.stripeCustomerId,
      stripeSubscriptionId: billingCustomer.stripeSubscriptionId,
      stripeEnvironment: billingCustomer.stripeEnvironment,
    })
    .from(billingCustomer)
    .where(eq(billingCustomer.userId, actor.userId))
    .limit(1);

  const stripeContext = getStripeBillingContext();
  const customerEnvironmentMatches = Boolean(
    stripeContext &&
    billing?.stripeEnvironment === stripeContext.identity.environment,
  );
  const paymentMethodConfigured = Boolean(
    customerEnvironmentMatches && billing?.stripeDefaultPaymentMethodId,
  );
  const stripeCheckoutConfigured = Boolean(stripeContext);
  const stripeCustomerConfigured = Boolean(
    customerEnvironmentMatches && billing?.stripeCustomerId,
  );

  return {
    accountUserId: actor.userId,
    actorApiKeyId: actor.apiKeyId,
    authType: actor.authType,
    billingEnvironment: stripeContext?.identity.environment ?? null,
    configured: stripeCheckoutConfigured,
    purchasesEnabled: billingPurchasesEnabled(),
    links: createBillingStatusLinks(),
    paymentMethodConfigured,
    paymentMethodConfiguredAt:
      billing?.paymentMethodConfiguredAt?.toISOString() ?? null,
    readiness: getBillingStatusReadiness({
      paymentMethodConfigured,
      stripeCheckoutConfigured,
      stripeCustomerConfigured,
    }),
    status: billing?.status ?? "inactive",
    stripeCheckoutConfigured,
    stripeCustomerConfigured,
    stripeSubscriptionConfigured: Boolean(
      customerEnvironmentMatches && billing?.stripeSubscriptionId,
    ),
  };
}

async function readBillingStatusActor(
  request: Request,
): Promise<BillingStatusActor | Response> {
  if (request.headers.has("authorization")) {
    const authResult = await authenticateApiRequest(request);

    if (authResult instanceof Response) {
      return authResult;
    }

    if (!authResult.canManageKeys) {
      return openAIError(
        "Only management keys can read account billing status.",
        403,
        "management_permission_required",
        "permission_error",
      );
    }

    return {
      apiKeyId: authResult.apiKeyId,
      authType: "management_key",
      userId: authResult.userId,
    };
  }

  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return {
    apiKeyId: null,
    authType: "session",
    userId: session.user.id,
  };
}

type StripeLedgerRefs = {
  stripeInvoiceId: string | null;
  stripePaymentIntentId: string | null;
  stripeReceiptUrl: string | null;
  stripeChargeId?: string | null;
};

type BillingAutoTopUpAttempt =
  | {
      amountMicroUsd: number;
      paymentIntentId: string;
      status: "succeeded";
    }
  | {
      amountMicroUsd: number;
      orderId: string;
      paymentIntentId: string;
      status: "pending_credit";
    }
  | {
      reason:
        | "billing_purchases_disabled"
        | "account_debt"
        | "already_topped_up_recently"
        | "auto_top_up_disabled"
        | "balance_above_threshold"
        | "missing_payment_method"
        | "off_session_not_enabled"
        | "payment_failed"
        | "stripe_not_configured"
        | "wallet_missing";
      status: "skipped";
    };

type BillingAutoTopUpAttemptSkipReason = Extract<
  BillingAutoTopUpAttempt,
  { status: "skipped" }
>["reason"];

export async function createCheckoutSessionForCurrentUser(amountUsd?: number) {
  const session = await readCurrentSession();
  if (!session) throw new Response("Unauthorized", { status: 401 });
  assertBillingPurchasesEnabled();
  const stripeContext = getStripeBillingContext();
  const stripe = stripeContext?.stripe;
  const requestedAmountUsd =
    amountUsd ??
    readPositiveInt(
      process.env.CREDIT_TOPUP_AMOUNT_USD,
      DEFAULT_CREDIT_TOPUP_USD,
    );
  const topUpAmountUsd = resolveCreditTopUpAmountUsd(requestedAmountUsd);
  const topUpMicroUsd = getCreditTopUpMicroUsd(topUpAmountUsd);

  if (!stripe) {
    return {
      error: "Stripe is not configured.",
      links: createBillingCheckoutLinks(),
    };
  }

  const authUrl = resolvePublicAppUrl();
  const customerId = await getOrCreateStripeCustomer(
    stripe,
    stripeContext.identity,
    session.user,
  );
  const { createCreditOrder, attachOrderCheckout } =
    await import("#/lib/payment-order.server");
  const order = await createCreditOrder({
    userId: session.user.id,
    environment: stripeContext.identity.environment,
    amountMicroUsd: topUpMicroUsd,
    chargeAmountCents: getStripeTopUpUnitAmountCents(topUpAmountUsd),
    stripeCustomerId: customerId,
  });
  const checkout = await stripe.checkout.sessions.create(
    {
      customer: customerId,
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: `$${topUpAmountUsd} WheelRouter credits`,
            },
            unit_amount: getStripeTopUpUnitAmountCents(topUpAmountUsd),
          },
          quantity: 1,
        },
      ],
      metadata: {
        billingEnvironment: stripeContext.identity.environment,
        creditsMicroUsd: String(topUpMicroUsd),
        userId: session.user.id,
        wheelrouterOrderId: order.id,
      },
      payment_intent_data: {
        metadata: {
          billingEnvironment: stripeContext.identity.environment,
          creditsMicroUsd: String(topUpMicroUsd),
          userId: session.user.id,
          wheelrouterOrderId: order.id,
        },
      },
      mode: "payment",
      // Checkout starts from the Credits/Billing surface, so return there with a
      // lightweight status flag. The webhook remains the source of truth for
      // adding credits; this query string only drives user feedback.
      success_url: `${authUrl}/billing?credits=success`,
      cancel_url: `${authUrl}/billing?credits=cancelled`,
    },
    { idempotencyKey: `wheelrouter-checkout:${order.id}` },
  );
  assertStripeObjectEnvironment(stripeContext.identity, checkout);
  await attachOrderCheckout(order.id, checkout.id);

  return {
    links: createBillingCheckoutLinks(),
    url: checkout.url,
  };
}

export async function createPaymentMethodSetupSessionForCurrentUser() {
  const session = await readCurrentSession();
  if (!session) throw new Response("Unauthorized", { status: 401 });
  assertBillingPurchasesEnabled();
  const stripeContext = getStripeBillingContext();
  const stripe = stripeContext?.stripe;

  if (!stripe) {
    return {
      error: "Stripe is not configured.",
      links: createBillingCheckoutLinks(),
    };
  }

  const authUrl = resolvePublicAppUrl();
  const customerId = await getOrCreateStripeCustomer(
    stripe,
    stripeContext.identity,
    session.user,
  );
  const checkout = await stripe.checkout.sessions.create(
    buildHostedPaymentMethodSetupParams({
      cancelUrl: `${authUrl}/billing?payment_method=cancelled`,
      customerId,
      environment: stripeContext.identity.environment,
      purpose: "auto_top_up_payment_method",
      successUrl: `${authUrl}/billing?payment_method=success`,
      userId: session.user.id,
    }),
  );
  assertStripeObjectEnvironment(stripeContext.identity, checkout);

  return {
    links: createBillingCheckoutLinks(),
    url: checkout.url,
  };
}

// Onboarding-wizard variant of the payment-method setup session. Reuses the same
// Stripe `mode: 'setup'` flow (card data only ever touches Stripe — PCI SAQ-A)
// but redirects back into the wizard route instead of the billing page. When
// Stripe is not configured the wizard simply skips the payment step.
export async function createPaymentMethodSetupSessionForWizard(): Promise<
  { url: string } | { skipped: true } | { error: string }
> {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  if (!billingPurchasesEnabled()) return { skipped: true };

  const stripeContext = getStripeBillingContext();
  const stripe = stripeContext?.stripe;

  if (!stripe) {
    return { skipped: true };
  }

  const authUrl = resolvePublicAppUrl();
  const customerId = await getOrCreateStripeCustomer(
    stripe,
    stripeContext.identity,
    session.user,
  );
  const checkout = await stripe.checkout.sessions.create(
    buildHostedPaymentMethodSetupParams({
      cancelUrl: `${authUrl}/onboarding?step=3&stripe=cancelled`,
      customerId,
      environment: stripeContext.identity.environment,
      purpose: "onboarding_wizard_payment_method",
      successUrl: `${authUrl}/onboarding?step=4&stripe=success`,
      userId: session.user.id,
    }),
  );
  assertStripeObjectEnvironment(stripeContext.identity, checkout);

  if (!checkout.url) {
    return { error: "Stripe did not return a checkout URL." };
  }

  return { url: checkout.url };
}

export async function attemptAutoTopUpForUser(input: {
  trigger?: string;
  userId: string;
}): Promise<BillingAutoTopUpAttempt> {
  if (!billingPurchasesEnabled()) return { status: "skipped", reason: "billing_purchases_disabled" };
  const stripeContext = getStripeBillingContext();
  const stripe = stripeContext?.stripe;

  if (!stripe) {
    return { reason: "stripe_not_configured", status: "skipped" };
  }

  const activation = readOffSessionAutoTopUpConfig(
    stripeContext.identity.environment,
  );
  if (!activation.enabled) {
    return { reason: "off_session_not_enabled", status: "skipped" };
  }

  const [billing] = await db
    .select({
      autoTopUpAmountMicroUsd: creditWallet.autoTopUpAmountMicroUsd,
      autoTopUpCooldownUntil: creditWallet.autoTopUpCooldownUntil,
      testAutoTopUpCooldownUntil: creditWallet.testAutoTopUpCooldownUntil,
      autoTopUpEnabled: creditWallet.autoTopUpEnabled,
      balanceMicroUsd: creditWallet.balanceMicroUsd,
      testBalanceMicroUsd: creditWallet.testBalanceMicroUsd,
      lowBalanceAlertMicroUsd: creditWallet.lowBalanceAlertMicroUsd,
      stripeCustomerId: billingCustomer.stripeCustomerId,
      stripeDefaultPaymentMethodId:
        billingCustomer.stripeDefaultPaymentMethodId,
      stripeEnvironment: billingCustomer.stripeEnvironment,
    })
    .from(creditWallet)
    .leftJoin(billingCustomer, eq(billingCustomer.userId, creditWallet.userId))
    .where(eq(creditWallet.userId, input.userId))
    .limit(1);

  if (!billing) {
    return { reason: "wallet_missing", status: "skipped" };
  }
  assertOffSessionAutoTopUpWalletBounds({
    amountMicroUsd: billing.autoTopUpAmountMicroUsd,
    lowBalanceAlertMicroUsd: billing.lowBalanceAlertMicroUsd,
  });
  let authoritativeBalanceMicroUsd =
    stripeContext.identity.environment === "test"
      ? billing.testBalanceMicroUsd
      : billing.balanceMicroUsd;
  if (process.env.SUB2API_MANAGED_ENABLED === "true") {
    const { readManagedCoreConfig } =
      await import("./sub2api-managed-client.server");
    const config = readManagedCoreConfig();
    if (!config || config.environment !== stripeContext.identity.environment) {
      throw new Error("managed_core_billing_environment_mismatch");
    }
    const { assertNoManagedCoreDebt } =
      await import("./sub2api-managed-adjustment.server");
    try {
      await assertNoManagedCoreDebt({
        environment: config.environment,
        instanceId: config.instanceId,
        userId: input.userId,
      });
    } catch (error) {
      if (
        !(error instanceof Error) ||
        error.message !== "managed_core_account_debt"
      )
        throw error;
      await recordAutoTopUpAttempt({
        balanceAfterMicroUsd: authoritativeBalanceMicroUsd,
        billingEnvironment: stripeContext.identity.environment,
        reason: "account_debt",
        trigger: input.trigger,
        userId: input.userId,
      });
      return { reason: "account_debt", status: "skipped" };
    }
    const { getManagedCoreBalance } =
      await import("./sub2api-managed-account.server");
    const native = await getManagedCoreBalance(input.userId);
    if (!native || native.environment !== stripeContext.identity.environment) {
      throw new Error("managed_core_balance_unavailable");
    }
    authoritativeBalanceMicroUsd = native.balanceMicroUsd;
  }
  if (
    billing.stripeCustomerId &&
    billing.stripeEnvironment !== stripeContext.identity.environment
  ) {
    throw new Error(
      "Stored Stripe customer does not match the configured billing environment.",
    );
  }

  const paymentMethodConfigured = Boolean(
    billing.stripeCustomerId && billing.stripeDefaultPaymentMethodId,
  );
  // The persisted cooldown timestamp is the precise dedup gate; fall back to the
  // ledger scan so a recent manual/checkout top-up still suppresses a charge for
  // wallets predating the cooldown column.
  const persistedCooldownUntil =
    stripeContext.identity.environment === "test"
      ? billing.testAutoTopUpCooldownUntil
      : billing.autoTopUpCooldownUntil;
  const cooldownUntil =
    persistedCooldownUntil ??
    ((await hasRecentAutoTopUp(
      input.userId,
      stripeContext.identity.environment,
    ))
      ? nextAutoTopUpCooldownUntil()
      : null);

  // Single source of truth for the skip-reason ordering and Stripe gating
  // (see src/lib/credit-alert.ts). Stripe is already confirmed configured above.
  const decision = decideAutoTopUp({
    cooldownUntil,
    paymentMethodConfigured,
    stripeConfigured: true,
    wallet: {
      autoTopUpAmountMicroUsd: billing.autoTopUpAmountMicroUsd,
      autoTopUpEnabled: billing.autoTopUpEnabled,
      balanceMicroUsd: authoritativeBalanceMicroUsd,
      lowBalanceAlertMicroUsd: billing.lowBalanceAlertMicroUsd,
    },
  });

  if (!decision.proceed) {
    // stripe_not_configured is handled by the early return above; the decision
    // only surfaces the wallet/preference/cooldown skip reasons here.
    const reason = decision.reason as Exclude<
      AutoTopUpSkipReason,
      "stripe_not_configured"
    >;
    await recordAutoTopUpAttempt({
      balanceAfterMicroUsd: authoritativeBalanceMicroUsd,
      billingEnvironment: stripeContext.identity.environment,
      reason,
      trigger: input.trigger,
      userId: input.userId,
    });
    return { reason, status: "skipped" };
  }

  // decision.proceed implies paymentMethodConfigured, so both Stripe refs are
  // present; this guard re-narrows the nullable columns for the SDK call.
  if (!billing.stripeCustomerId || !billing.stripeDefaultPaymentMethodId) {
    return { reason: "missing_payment_method", status: "skipped" };
  }

  const amountCents = microUsdToStripeCents(decision.amountMicroUsd);
  const amountMicroUsd = amountCents * 10_000;
  const bucket = Math.floor(Date.now() / (5 * 60 * 1000));
  const {
    attachOrderPaymentIntent,
    fulfillPaymentIntentOrder,
    getOrCreateAutoTopUpOrder,
    markPaymentOrderFailed,
  } = await import("#/lib/payment-order.server");
  const order = await getOrCreateAutoTopUpOrder({
    amountMicroUsd,
    chargeAmountCents: amountCents,
    environment: stripeContext.identity.environment,
    sourceIdempotencyKey: `${input.userId}:${bucket}`,
    stripeCustomerId: billing.stripeCustomerId,
    userId: input.userId,
  });
  const orderAmountCents = order.chargeAmountCents;
  const orderAmountMicroUsd = order.amountMicroUsd;
  let paymentIntentId: string | null = order.stripePaymentIntentId;
  let paymentCaptured = order.status === "pending_credit";

  try {
    const paymentIntent = order.stripePaymentIntentId
      ? await stripe.paymentIntents.retrieve(order.stripePaymentIntentId, {
          expand: ["latest_charge"],
        })
      : await stripe.paymentIntents.create(
          {
            amount: orderAmountCents,
            confirm: true,
            currency: "usd",
            customer: billing.stripeCustomerId,
            description: "WheelRouter auto top-up",
            expand: ["latest_charge"],
            metadata: {
              billingEnvironment: stripeContext.identity.environment,
              creditsMicroUsd: String(orderAmountMicroUsd),
              purpose: "auto_top_up",
              trigger: input.trigger ?? "low_balance",
              userId: input.userId,
              wheelrouterOrderId: order.id,
            },
            off_session: true,
            payment_method: billing.stripeDefaultPaymentMethodId,
          },
          { idempotencyKey: `wheelrouter-auto-top-up:${order.id}` },
        );
    assertStripeObjectEnvironment(stripeContext.identity, paymentIntent);
    paymentIntentId = paymentIntent.id;
    // Capture is a Stripe fact, even if the next local persistence step fails.
    // Keep that receipt recoverable rather than reporting an unpaid failure.
    if (paymentIntent.status === "succeeded") paymentCaptured = true;
    await attachOrderPaymentIntent(order.id, paymentIntent.id);

    if (paymentIntent.status !== "succeeded") {
      await markPaymentOrderFailed(
        order.id,
        paymentIntent.last_payment_error?.code ?? paymentIntent.status,
      );
      await recordAutoTopUpAttempt({
        balanceAfterMicroUsd:
          stripeContext.identity.environment === "test"
            ? billing.testBalanceMicroUsd
            : billing.balanceMicroUsd,
        billingEnvironment: stripeContext.identity.environment,
        errorCode: paymentIntent.last_payment_error?.code,
        reason: "payment_failed",
        stripeStatus: paymentIntent.status,
        stripePaymentIntentId: paymentIntent.id,
        trigger: input.trigger,
        userId: input.userId,
      });
      return { reason: "payment_failed", status: "skipped" };
    }
    const fulfilled = await fulfillPaymentIntentOrder(paymentIntent, {
      stripeChargeId: readChargeIdFromPaymentIntent(paymentIntent),
      stripeReceiptUrl: readReceiptUrlFromPaymentIntent(paymentIntent),
    });
    if (fulfilled !== true) {
      return {
        amountMicroUsd: orderAmountMicroUsd,
        orderId: order.id,
        paymentIntentId: paymentIntent.id,
        status: "pending_credit",
      };
    }

    // Start the dedup cooldown so the next low-balance debit in this window does
    // not fan out into a second off-session charge. This is an additive wallet
    // field write; the credit grant above remains the ledger source of truth.
    await db
      .update(creditWallet)
      .set(
        stripeContext.identity.environment === "test"
          ? { testAutoTopUpCooldownUntil: nextAutoTopUpCooldownUntil() }
          : { autoTopUpCooldownUntil: nextAutoTopUpCooldownUntil() },
      )
      .where(eq(creditWallet.userId, input.userId));

    return {
      amountMicroUsd: orderAmountMicroUsd,
      paymentIntentId: paymentIntent.id,
      status: "succeeded",
    };
  } catch (error) {
    if (paymentCaptured && paymentIntentId) {
      return {
        amountMicroUsd: orderAmountMicroUsd,
        orderId: order.id,
        paymentIntentId,
        status: "pending_credit",
      };
    }
    const stripeError = readStripeAutoTopUpErrorMetadata(error);
    await recordAutoTopUpAttempt({
      balanceAfterMicroUsd: authoritativeBalanceMicroUsd,
      billingEnvironment: stripeContext.identity.environment,
      errorCode: stripeError.errorCode,
      reason: "payment_failed",
      stripeStatus: stripeError.stripeStatus,
      trigger: input.trigger,
      userId: input.userId,
    });
    return { reason: "payment_failed", status: "skipped" };
  }
}

export async function attemptAutoTopUpForCurrentUser() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  const result = await attemptAutoTopUpForUser({
    trigger: "manual_billing_recovery",
    userId: session.user.id,
  });
  const { getCreditWalletForCurrentUser } =
    await import("#/lib/credits.server");

  return {
    links: createBillingCheckoutLinks(),
    settings: await getCreditWalletForCurrentUser(),
    ...result,
  };
}

async function hasRecentAutoTopUp(
  userId: string,
  billingEnvironment: BillingEnvironment,
) {
  const cutoff = new Date(Date.now() - 5 * 60 * 1000);
  const [recentOrder] = await db
    .select({ id: billingCreditOrder.id })
    .from(billingCreditOrder)
    .where(
      and(
        eq(billingCreditOrder.userId, userId),
        eq(billingCreditOrder.environment, billingEnvironment),
        eq(billingCreditOrder.source, "auto_top_up"),
        eq(billingCreditOrder.status, "credited"),
        gte(billingCreditOrder.creditedAt, cutoff),
      ),
    )
    .orderBy(desc(billingCreditOrder.creditedAt))
    .limit(1);
  if (recentOrder) return true;
  const [recent] = await db
    .select({ id: creditLedger.id })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.userId, userId),
        eq(creditLedger.type, "topup"),
        eq(creditLedger.billingEnvironment, billingEnvironment),
        gte(creditLedger.createdAt, cutoff),
      ),
    )
    .orderBy(desc(creditLedger.createdAt))
    .limit(1);

  return Boolean(recent);
}

async function recordAutoTopUpAttempt(input: {
  balanceAfterMicroUsd: number;
  billingEnvironment: BillingEnvironment;
  errorCode?: string | null;
  reason: BillingAutoTopUpAttemptSkipReason;
  stripeStatus?: string | null;
  stripePaymentIntentId?: string;
  trigger?: string;
  userId: string;
}) {
  const bucket = Math.floor(Date.now() / (5 * 60 * 1000));
  const trigger = input.trigger ?? "low_balance";
  const stripeStatus = normalizeAttemptMetadataValue(input.stripeStatus);
  const errorCode = normalizeAttemptMetadataValue(input.errorCode);
  const details = [
    `Trigger: ${trigger}.`,
    stripeStatus ? `Stripe status: ${stripeStatus}.` : null,
    errorCode ? `Error code: ${errorCode}.` : null,
  ]
    .filter(Boolean)
    .join(" ");

  try {
    await db.insert(creditLedger).values({
      id: randomUUID(),
      userId: input.userId,
      type: "adjustment",
      billingEnvironment: input.billingEnvironment,
      externalId: buildBillingEnvironmentScopedId(
        input.billingEnvironment,
        `auto_top_up_attempt:${input.userId}:${input.reason}:${bucket}`,
      ),
      stripePaymentIntentId: input.stripePaymentIntentId,
      amountMicroUsd: 0,
      balanceAfterMicroUsd: input.balanceAfterMicroUsd,
      description: `Auto top-up attempt skipped: ${input.reason}. ${details}`,
    });
  } catch {
    // Attempt notes are support breadcrumbs. Duplicate 5-minute buckets or
    // telemetry write failures must not block user traffic or manual recovery.
  }
}

function readStripeAutoTopUpErrorMetadata(error: unknown) {
  if (error instanceof Stripe.errors.StripeError) {
    const paymentIntent =
      "payment_intent" in error && typeof error.payment_intent === "object"
        ? error.payment_intent
        : null;

    return {
      errorCode: error.code ?? error.decline_code ?? error.type,
      stripeStatus:
        paymentIntent &&
        "status" in paymentIntent &&
        typeof paymentIntent.status === "string"
          ? paymentIntent.status
          : error.type,
    };
  }

  return {
    errorCode: null,
    stripeStatus: null,
  };
}

function normalizeAttemptMetadataValue(value: string | null | undefined) {
  return value?.trim().replaceAll(/\s+/g, "_").slice(0, 96) || null;
}

function microUsdToStripeCents(amountMicroUsd: number) {
  return Math.max(1, Math.round(amountMicroUsd / 10_000));
}

function readReceiptUrlFromPaymentIntent(paymentIntent: Stripe.PaymentIntent) {
  const latestCharge = paymentIntent.latest_charge;

  return latestCharge && typeof latestCharge !== "string"
    ? latestCharge.receipt_url
    : null;
}

function readChargeIdFromPaymentIntent(paymentIntent: Stripe.PaymentIntent) {
  const latestCharge = paymentIntent.latest_charge;
  return typeof latestCharge === "string"
    ? latestCharge
    : (latestCharge?.id ?? null);
}

async function getOrCreateStripeCustomer(
  stripe: Stripe,
  identity: StripeBillingIdentity,
  user: { id: string; email: string; name: string },
) {
  const [existing] = await db
    .select({
      stripeCustomerId: billingCustomer.stripeCustomerId,
      stripeEnvironment: billingCustomer.stripeEnvironment,
    })
    .from(billingCustomer)
    .where(eq(billingCustomer.userId, user.id))
    .limit(1);

  if (existing) {
    if (existing.stripeEnvironment !== identity.environment) {
      throw new Error(
        "Stored Stripe customer belongs to a different or legacy billing environment.",
      );
    }
    return existing.stripeCustomerId;
  }

  const customer = await stripe.customers.create({
    email: user.email,
    name: user.name,
    metadata: { billingEnvironment: identity.environment, userId: user.id },
  });
  assertStripeObjectEnvironment(identity, customer);

  await db.insert(billingCustomer).values({
    id: randomUUID(),
    userId: user.id,
    stripeCustomerId: customer.id,
    stripeEnvironment: identity.environment,
  });

  return customer.id;
}

export async function handleStripeWebhook(request: Request) {
  const stripeContext = getStripeBillingContext();
  const stripe = stripeContext?.stripe;
  const secret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!stripe || !secret) {
    return apiErrorResponse(
      API_ERROR_CODES.stripeWebhookNotConfigured,
      "Stripe webhook is not configured.",
      501,
    );
  }

  const signature = request.headers.get("stripe-signature");

  if (!signature) {
    return apiErrorResponse(
      API_ERROR_CODES.missingStripeSignature,
      "Missing Stripe signature.",
      400,
    );
  }

  const body = await request.text();
  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(body, signature, secret);
  } catch {
    return apiErrorResponse(
      API_ERROR_CODES.invalidStripeSignature,
      "Invalid Stripe signature.",
      400,
    );
  }

  try {
    assertStripeObjectEnvironment(stripeContext.identity, event);
  } catch {
    return apiErrorResponse(
      API_ERROR_CODES.stripeWebhookProcessingFailed,
      "Stripe webhook mode does not match this billing environment.",
      400,
    );
  }

  const claim = await startStripeWebhookEvent(
    stripeContext.identity.environment,
    event,
  );

  if (claim.status === "processed") {
    return Response.json({ received: true, duplicate: true });
  }
  if (claim.status === "busy") return stripeWebhookRetryResponse();

  try {
    await processStripeWebhookEvent(stripe, stripeContext.identity, event);
    const completed = await markStripeWebhookEventProcessed(
      stripeContext.identity.environment,
      event,
      claim.token,
    );
    if (!completed) return stripeWebhookRetryResponse();
  } catch (error) {
    const failed = await markStripeWebhookEventFailed(
      stripeContext.identity.environment,
      event,
      claim.token,
      error,
    );
    if (!failed) return stripeWebhookRetryResponse();

    return apiErrorResponse(
      API_ERROR_CODES.stripeWebhookProcessingFailed,
      "Stripe webhook processing failed.",
      500,
    );
  }

  return Response.json({ received: true });
}

function stripeWebhookRetryResponse() {
  const response = apiErrorResponse(
    API_ERROR_CODES.stripeWebhookProcessingFailed,
    "Stripe webhook processing is incomplete. Retry delivery.",
    503,
  );
  response.headers.set(
    "Retry-After",
    String(STRIPE_WEBHOOK_RETRY_AFTER_SECONDS),
  );
  return response;
}

async function processStripeWebhookEvent(
  stripe: Stripe,
  identity: StripeBillingIdentity,
  event: Stripe.Event,
) {
  if (
    event.type === "customer.subscription.created" ||
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted"
  ) {
    const subscription = event.data.object;
    const customerId =
      typeof subscription.customer === "string"
        ? subscription.customer
        : subscription.customer.id;

    await db
      .update(billingCustomer)
      .set({
        status: subscription.status,
        stripeSubscriptionId: subscription.id,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(billingCustomer.stripeCustomerId, customerId),
          eq(billingCustomer.stripeEnvironment, identity.environment),
        ),
      );
  }

  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const checkout = event.data.object;
    assertStripeObjectEnvironment(identity, checkout);

    if (checkout.mode === "payment" && checkout.payment_status === "paid") {
      const stripeRefs = await readStripeLedgerRefs(stripe, checkout);
      const { fulfillCheckoutOrder } =
        await import("#/lib/payment-order.server");
      if (await fulfillCheckoutOrder(checkout, stripeRefs)) return;
      const userId = checkout.metadata?.userId;
      const creditsMicroUsd = readPositiveInt(
        checkout.metadata?.creditsMicroUsd,
        0,
      );

      if (userId && creditsMicroUsd > 0) {
        const { grantCredits } = await import("#/lib/credits.server");
        await grantCredits({
          amountMicroUsd: creditsMicroUsd,
          billingEnvironment: identity.environment,
          description: `Stripe credit top-up ${checkout.id}`,
          externalId: buildBillingEnvironmentScopedId(
            identity.environment,
            `checkout:${checkout.id}`,
          ),
          stripeCheckoutSessionId: checkout.id,
          stripeInvoiceId: stripeRefs.stripeInvoiceId,
          stripePaymentIntentId: stripeRefs.stripePaymentIntentId,
          stripeReceiptUrl: stripeRefs.stripeReceiptUrl,
          userId,
        });
      }
    }

    if (checkout.mode === "setup") {
      await markBillingPaymentMethodConfigured(stripe, identity, checkout);
    }
  }

  if (event.type === "payment_intent.succeeded") {
    const paymentIntent = event.data.object;
    assertStripeObjectEnvironment(identity, paymentIntent);
    if (paymentIntent.metadata?.purpose === "auto_top_up") {
      const { fulfillPaymentIntentOrder } =
        await import("#/lib/payment-order.server");
      await fulfillPaymentIntentOrder(paymentIntent, {
        stripeChargeId: readChargeIdFromPaymentIntent(paymentIntent),
        stripeReceiptUrl: readReceiptUrlFromPaymentIntent(paymentIntent),
      });
    }
  }

  if (event.type === "charge.succeeded") {
    const charge = event.data.object;
    const stripeRefs = readStripeLedgerRefsFromCharge(charge);

    if (stripeRefs.stripePaymentIntentId || stripeRefs.stripeInvoiceId) {
      const { updateCreditLedgerStripeRefs } =
        await import("#/lib/credits.server");
      await updateCreditLedgerStripeRefs({
        ...stripeRefs,
        billingEnvironment: identity.environment,
      });
    }
  }

  if (event.type === "charge.refunded") {
    const charge = event.data.object;
    const refunds = charge.refunds?.data ?? [];
    if (refunds.length === 0) throw new Error("stripe_refund_object_missing");
    for (const refund of refunds) {
      const handled = await reconcileManagedAdjustment({
        action: "debit",
        adjustmentAmountCents: refund.amount,
        billingEnvironment: identity.environment,
        kind: "refund",
        stripeAdjustmentId: refund.id,
        stripeChargeId: charge.id,
        stripeCustomerId: readStripeCustomerId(charge.customer),
        stripeEventId: event.id,
        stripeOrderId:
          refund.metadata?.wheelrouterOrderId ??
          charge.metadata?.wheelrouterOrderId,
        stripePaymentIntentId: readStripePaymentIntentId(charge.payment_intent),
      });
      if (!handled)
        await recordRefundedCharge(charge, refund, identity.environment);
    }
  }

  if (event.type === "charge.dispute.created") {
    const dispute = event.data.object;
    const handled = await reconcileManagedAdjustment({
      action: "debit",
      adjustmentAmountCents: dispute.amount,
      billingEnvironment: identity.environment,
      kind: "dispute",
      stripeAdjustmentId: dispute.id,
      stripeChargeId: readStripeDisputeChargeId(dispute),
      stripeCustomerId: readStripeDisputeCustomerId(dispute),
      stripeEventId: event.id,
      stripeOrderId:
        dispute.metadata?.wheelrouterOrderId ??
        readStripeDisputeOrderId(dispute),
      stripePaymentIntentId:
        readStripeLedgerRefsFromDispute(dispute).stripePaymentIntentId,
    });
    if (!handled) await recordCreatedDispute(dispute, identity.environment);
  }

  if (
    event.type === "charge.dispute.closed" &&
    event.data.object.status === "won"
  ) {
    const dispute = event.data.object;
    await reconcileManagedAdjustment({
      action: "reverse",
      adjustmentAmountCents: dispute.amount,
      billingEnvironment: identity.environment,
      kind: "dispute",
      stripeAdjustmentId: dispute.id,
      stripeChargeId: readStripeDisputeChargeId(dispute),
      stripeCustomerId: readStripeDisputeCustomerId(dispute),
      stripeEventId: event.id,
      stripeOrderId:
        dispute.metadata?.wheelrouterOrderId ??
        readStripeDisputeOrderId(dispute),
      stripePaymentIntentId:
        readStripeLedgerRefsFromDispute(dispute).stripePaymentIntentId,
    });
  }
}

async function reconcileManagedAdjustment(
  input: Parameters<
    (typeof import("./sub2api-managed-adjustment.server"))["reconcileManagedStripeAdjustment"]
  >[0],
) {
  const { reconcileManagedStripeAdjustment } =
    await import("./sub2api-managed-adjustment.server");
  return (await reconcileManagedStripeAdjustment(input)).handled;
}

async function markBillingPaymentMethodConfigured(
  stripe: Stripe,
  identity: StripeBillingIdentity,
  checkout: Stripe.Checkout.Session,
) {
  const customerId =
    typeof checkout.customer === "string"
      ? checkout.customer
      : checkout.customer?.id;
  const setupIntentId =
    typeof checkout.setup_intent === "string"
      ? checkout.setup_intent
      : checkout.setup_intent?.id;

  if (!customerId || !setupIntentId) {
    return;
  }

  const setupIntent = await stripe.setupIntents.retrieve(setupIntentId);
  assertStripeObjectEnvironment(identity, setupIntent);
  if (setupIntent.status !== "succeeded") return;
  const paymentMethodId =
    typeof setupIntent.payment_method === "string"
      ? setupIntent.payment_method
      : setupIntent.payment_method?.id;

  if (!paymentMethodId) {
    return;
  }

  await db
    .update(billingCustomer)
    .set({
      paymentMethodConfiguredAt: new Date(),
      stripeDefaultPaymentMethodId: paymentMethodId,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(billingCustomer.stripeCustomerId, customerId),
        eq(billingCustomer.stripeEnvironment, identity.environment),
      ),
    );
}

async function readStripeLedgerRefs(
  stripe: Stripe,
  checkout: Stripe.Checkout.Session,
): Promise<StripeLedgerRefs> {
  const paymentIntentId =
    typeof checkout.payment_intent === "string"
      ? checkout.payment_intent
      : checkout.payment_intent?.id;
  const invoiceId =
    typeof checkout.invoice === "string"
      ? checkout.invoice
      : checkout.invoice?.id;
  let receiptUrl: string | null = null;
  let stripeChargeId: string | null = null;

  if (paymentIntentId) {
    try {
      // Stripe Checkout does not expose receipt_url directly on the session.
      // Persisting the charge receipt keeps our wallet ledger useful before we
      // introduce a dedicated invoice table.
      const paymentIntent = await stripe.paymentIntents.retrieve(
        paymentIntentId,
        {
          expand: ["latest_charge"],
        },
      );
      const latestCharge = paymentIntent.latest_charge;

      if (latestCharge && typeof latestCharge !== "string") {
        stripeChargeId = latestCharge.id;
        receiptUrl = latestCharge.receipt_url;
      } else if (typeof latestCharge === "string") {
        stripeChargeId = latestCharge;
      }
    } catch {
      receiptUrl = null;
    }
  }

  return {
    stripeInvoiceId: invoiceId ?? null,
    stripePaymentIntentId: paymentIntentId ?? null,
    stripeReceiptUrl: receiptUrl,
    stripeChargeId,
  };
}

function readStripePaymentIntentId(value: Stripe.Charge["payment_intent"]) {
  return typeof value === "string" ? value : (value?.id ?? null);
}

function readStripeCustomerId(value: Stripe.Charge["customer"]) {
  return typeof value === "string" ? value : (value?.id ?? null);
}

function readStripeDisputeChargeId(dispute: Stripe.Dispute) {
  return typeof dispute.charge === "string"
    ? dispute.charge
    : (dispute.charge?.id ?? null);
}

function readStripeDisputeCustomerId(dispute: Stripe.Dispute) {
  return dispute.charge && typeof dispute.charge !== "string"
    ? readStripeCustomerId(dispute.charge.customer)
    : null;
}

function readStripeDisputeOrderId(dispute: Stripe.Dispute) {
  return dispute.charge && typeof dispute.charge !== "string"
    ? (dispute.charge.metadata?.wheelrouterOrderId ?? null)
    : null;
}

function readStripeLedgerRefsFromCharge(
  charge: Stripe.Charge,
): StripeLedgerRefs {
  const chargeWithInvoice = charge as Stripe.Charge & {
    invoice?: { id?: string } | string | null;
  };
  const paymentIntentId =
    typeof charge.payment_intent === "string"
      ? charge.payment_intent
      : charge.payment_intent?.id;
  const invoiceId =
    typeof chargeWithInvoice.invoice === "string"
      ? chargeWithInvoice.invoice
      : chargeWithInvoice.invoice?.id;

  return {
    stripeInvoiceId: invoiceId ?? null,
    stripePaymentIntentId: paymentIntentId ?? null,
    stripeReceiptUrl: charge.receipt_url,
  };
}

function readStripeLedgerRefsFromDispute(
  dispute: Stripe.Dispute,
): StripeLedgerRefs {
  let paymentIntentId =
    typeof dispute.payment_intent === "string"
      ? dispute.payment_intent
      : dispute.payment_intent?.id;

  if (
    !paymentIntentId &&
    dispute.charge &&
    typeof dispute.charge !== "string"
  ) {
    paymentIntentId =
      typeof dispute.charge.payment_intent === "string"
        ? dispute.charge.payment_intent
        : dispute.charge.payment_intent?.id;
  }

  return {
    stripeInvoiceId: null,
    stripePaymentIntentId: paymentIntentId ?? null,
    stripeReceiptUrl: null,
  };
}

async function recordRefundedCharge(
  charge: Stripe.Charge,
  refund: Stripe.Refund,
  billingEnvironment: BillingEnvironment,
) {
  const refundId = refund.id;
  const amountMicroUsd = stripeMinorUnitsToMicroUsd(
    refund.amount,
    charge.currency,
  );

  if (!amountMicroUsd) {
    return;
  }

  const stripeRefs = readStripeLedgerRefsFromCharge(charge);
  const { findCreditLedgerUserByStripeRefs, recordCreditAdjustment } =
    await import("#/lib/credits.server");
  const userId = requireStripeAdjustmentUserId(
    {
      ledgerUserId: await findCreditLedgerUserByStripeRefs({
        ...stripeRefs,
        billingEnvironment,
      }),
      metadataUserId: charge.metadata.userId,
    },
    `refund ${refundId}`,
  );

  await recordCreditAdjustment({
    amountMicroUsd: -amountMicroUsd,
    billingEnvironment,
    description: `Stripe refund ${refundId}`,
    externalId: buildBillingEnvironmentScopedId(
      billingEnvironment,
      buildStripeLedgerExternalId("refund", refundId),
    ),
    stripeInvoiceId: stripeRefs.stripeInvoiceId,
    stripePaymentIntentId: stripeRefs.stripePaymentIntentId,
    stripeReceiptUrl: stripeRefs.stripeReceiptUrl,
    type: "refund",
    userId,
  });
}

async function recordCreatedDispute(
  dispute: Stripe.Dispute,
  billingEnvironment: BillingEnvironment,
) {
  const amountMicroUsd = stripeMinorUnitsToMicroUsd(
    dispute.amount,
    dispute.currency,
  );

  if (!amountMicroUsd) {
    return;
  }

  const stripeRefs = readStripeLedgerRefsFromDispute(dispute);
  const { findCreditLedgerUserByStripeRefs, recordCreditAdjustment } =
    await import("#/lib/credits.server");
  const userId = requireStripeAdjustmentUserId(
    {
      ledgerUserId: await findCreditLedgerUserByStripeRefs({
        ...stripeRefs,
        billingEnvironment,
      }),
      metadataUserId: dispute.metadata.userId,
    },
    `dispute ${dispute.id}`,
  );

  await recordCreditAdjustment({
    amountMicroUsd: -amountMicroUsd,
    billingEnvironment,
    description: `Stripe dispute ${dispute.id}`,
    externalId: buildBillingEnvironmentScopedId(
      billingEnvironment,
      buildStripeLedgerExternalId("dispute", dispute.id),
    ),
    stripeInvoiceId: stripeRefs.stripeInvoiceId,
    stripePaymentIntentId: stripeRefs.stripePaymentIntentId,
    stripeReceiptUrl: stripeRefs.stripeReceiptUrl,
    type: "dispute",
    userId,
  });
}

export async function startStripeWebhookEvent(
  billingEnvironment: BillingEnvironment,
  event: Pick<Stripe.Event, "id" | "type" | "livemode">,
) {
  const scopedId = buildBillingEnvironmentScopedId(
    billingEnvironment,
    event.id,
  );
  const token = randomUUID();
  const leaseDuration = sql`${STRIPE_WEBHOOK_PROCESSING_LEASE_SECONDS} * interval '1 second'`;
  return claimStripeWebhookEvent({
    tryClaim: async () => {
      const [claimed] = await db
        .insert(stripeWebhookEvent)
        .values({
          id: scopedId,
          billingEnvironment,
          livemode: event.livemode,
          stripeEventId: event.id,
          type: event.type,
          processingToken: token,
          processingLeaseExpiresAt: sql`clock_timestamp() + ${leaseDuration}`,
        })
        .onConflictDoUpdate({
          target: stripeWebhookEvent.id,
          set: {
            errorMessage: null,
            processedAt: null,
            status: STRIPE_WEBHOOK_EVENT_STATUS.processing,
            processingToken: token,
            processingLeaseExpiresAt: sql`clock_timestamp() + ${leaseDuration}`,
          },
          // Conflict locking and this predicate are one atomic claim. Legacy
          // receipts receive the same grace period from their database timestamp.
          setWhere: sql`${stripeWebhookEvent.status} = 'failed' OR (
          ${stripeWebhookEvent.status} = 'processing' AND
          coalesce(${stripeWebhookEvent.processingLeaseExpiresAt},
            ${stripeWebhookEvent.createdAt} + ${leaseDuration}) <= clock_timestamp()
        )`,
        })
        .returning({ token: stripeWebhookEvent.processingToken });
      return claimed?.token ?? null;
    },
    readStatus: async () => {
      const [existing] = await db
        .select({ status: stripeWebhookEvent.status })
        .from(stripeWebhookEvent)
        .where(eq(stripeWebhookEvent.id, scopedId))
        .limit(1);
      return existing?.status;
    },
  });
}

export async function markStripeWebhookEventProcessed(
  billingEnvironment: BillingEnvironment,
  event: Pick<Stripe.Event, "id">,
  token: string,
) {
  const completed = await db
    .update(stripeWebhookEvent)
    .set({
      errorMessage: null,
      processedAt: sql`clock_timestamp()`,
      status: STRIPE_WEBHOOK_EVENT_STATUS.processed,
    })
    .where(
      and(
        eq(
          stripeWebhookEvent.id,
          buildBillingEnvironmentScopedId(billingEnvironment, event.id),
        ),
        eq(stripeWebhookEvent.status, STRIPE_WEBHOOK_EVENT_STATUS.processing),
        eq(stripeWebhookEvent.processingToken, token),
        sql`${stripeWebhookEvent.processingLeaseExpiresAt} > clock_timestamp()`,
      ),
    )
    .returning({ id: stripeWebhookEvent.id });
  return completed.length === 1;
}

export async function markStripeWebhookEventFailed(
  billingEnvironment: BillingEnvironment,
  event: Pick<Stripe.Event, "id">,
  token: string,
  error: unknown,
) {
  const failed = await db
    .update(stripeWebhookEvent)
    .set({
      errorMessage: formatWebhookError(error),
      status: STRIPE_WEBHOOK_EVENT_STATUS.failed,
    })
    .where(
      and(
        eq(
          stripeWebhookEvent.id,
          buildBillingEnvironmentScopedId(billingEnvironment, event.id),
        ),
        eq(stripeWebhookEvent.status, STRIPE_WEBHOOK_EVENT_STATUS.processing),
        eq(stripeWebhookEvent.processingToken, token),
        sql`${stripeWebhookEvent.processingLeaseExpiresAt} > clock_timestamp()`,
      ),
    )
    .returning({ id: stripeWebhookEvent.id });
  return failed.length === 1;
}

function formatWebhookError(error: unknown) {
  if (error instanceof Error) {
    return error.message.slice(0, 1_000);
  }

  return "Unknown Stripe webhook processing error.";
}

function readPositiveInt(input: string | undefined | null, fallback: number) {
  if (!input) {
    return fallback;
  }

  const value = Number(input);

  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

export async function createEmbeddedCreditsCheckoutForCurrentUser(
  input: import("./credits-checkout").CreditsCheckoutInput,
) {
  const session = await readCurrentSession();
  if (!session) throw new Response("Unauthorized", { status: 401 });
  assertBillingPurchasesEnabled();
  const context = getStripeBillingContext();
  const publishableKey = process.env.STRIPE_PUBLISHABLE_KEY?.trim();
  if (!context || !publishableKey)
    return { error: "payment_not_configured" as const };
  if (!publishableKey.startsWith(`pk_${context.identity.environment}_`))
    return { error: "payment_not_configured" as const };
  const { buildCreditsCheckoutParams } = await import("#/lib/credits-checkout");
  try {
    const customerId = await getOrCreateStripeCustomer(
      context.stripe,
      context.identity,
      session.user,
    );
    const params = buildCreditsCheckoutParams({
      ...input,
      customerId,
      userId: session.user.id,
      environment: context.identity.environment,
      appUrl: resolvePublicAppUrl(),
    });
    const { createCreditOrder, attachOrderCheckout } =
      await import("#/lib/payment-order.server");
    const order =
      input.mode === "payment"
        ? await createCreditOrder({
            userId: session.user.id,
            environment: context.identity.environment,
            amountMicroUsd: input.amountUsd * 1_000_000,
            chargeAmountCents: input.amountUsd * 100,
            stripeCustomerId: customerId,
          })
        : null;
    if (order) {
      params.metadata = { ...params.metadata, wheelrouterOrderId: order.id };
      params.payment_intent_data = {
        ...params.payment_intent_data,
        metadata: {
          ...params.payment_intent_data?.metadata,
          wheelrouterOrderId: order.id,
        },
      };
    }
    const checkout = await context.stripe.checkout.sessions.create(
      params,
      order
        ? { idempotencyKey: `wheelrouter-checkout:${order.id}` }
        : undefined,
    );
    assertStripeObjectEnvironment(context.identity, checkout);
    if (order) await attachOrderCheckout(order.id, checkout.id);
    if (input.hosted) {
      if (
        !checkout.url ||
        new URL(checkout.url).origin !== "https://checkout.stripe.com"
      )
        return { error: "payment_unavailable" as const };
      return { url: checkout.url };
    }
    if (!checkout.client_secret)
      return { error: "payment_unavailable" as const };
    return { clientSecret: checkout.client_secret, publishableKey };
  } catch (error) {
    if (
      input.crypto &&
      error instanceof Stripe.errors.StripeInvalidRequestError &&
      error.param?.startsWith("payment_method_types")
    ) {
      return { error: "crypto_not_available" as const };
    }
    return { error: "payment_unavailable" as const };
  }
}
