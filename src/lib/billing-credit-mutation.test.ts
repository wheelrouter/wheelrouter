import { describe, expect, it, vi } from "vitest";

import {
  buildAutoTopUpVisibility,
  buildBillingSettingsObservability,
  executeIdempotentCreditMutation,
} from "#/lib/credits.server";

describe("billing credit mutation transaction semantics", () => {
  it("locks before claiming an idempotency key and never mutates a duplicate", async () => {
    const calls: string[] = [];
    const updateBalance = vi.fn(async () => 99);
    const insertLedger = vi.fn(async () => undefined);
    const result = await executeIdempotentCreditMutation(
      { billingEnvironment: "test", externalId: "stripe:test:checkout:cs_1" },
      {
        lockWallet: async () => {
          calls.push("lock");
          return { balanceMicroUsd: 1_000, testBalanceMicroUsd: 25 };
        },
        findExisting: async () => {
          calls.push("claim");
          return true;
        },
        updateBalance,
        insertLedger,
      },
    );
    expect(calls).toEqual(["lock", "claim"]);
    expect(result.balanceMicroUsd).toBe(25);
    expect(updateBalance).not.toHaveBeenCalled();
    expect(insertLedger).not.toHaveBeenCalled();
  });

  it("reports test balance and strict Stripe readiness in test mode", () => {
    const observability = buildBillingSettingsObservability(
      {
        autoTopUpAmountMicroUsd: 1_000_000,
        autoTopUpEnabled: true,
        balanceMicroUsd: 9_000_000,
        testBalanceMicroUsd: 25_000,
        id: "wallet_1",
        lowBalanceAlertMicroUsd: 100_000,
      },
      {
        paymentMethodConfigured: true,
        paymentMethodConfiguredAt: null,
      },
      {
        amount: 1,
        amount_micro_usd: 1_000_000,
        blocker_reason: null,
        current_status: "ready_to_attempt",
        enabled: true,
        last_attempt_at: null,
        last_attempt_error_code: null,
        last_attempt_external_id: null,
        last_attempt_reason: null,
        last_attempt_stripe_status: null,
        last_top_up_amount: null,
        last_top_up_amount_micro_usd: null,
        last_top_up_at: null,
        last_top_up_external_id: null,
        last_top_up_payment_intent_id: null,
        payment_method_configured: true,
        payment_method_configured_at: null,
        requires_support_follow_up: false,
        stripe_configured: true,
        support_action: "attempt_auto_top_up",
        support_action_href: "/api/billing/auto-top-up/attempt",
      },
      { environment: "test", livemode: false },
    );

    expect(observability).toMatchObject({
      balanceMicroUsd: 25_000,
      billingEnvironment: "test",
      isLowBalance: true,
      liveBalanceMicroUsd: 9_000_000,
      stripeCheckoutConfigured: true,
      topUpRequiredToThresholdMicroUsd: 75_000,
    });
  });

  it("uses the test balance when deciding whether auto top-up is needed", () => {
    const visibility = buildAutoTopUpVisibility({
      latestAutoTopUp: null,
      latestAutoTopUpAttempt: null,
      paymentMethod: {
        paymentMethodConfigured: true,
        paymentMethodConfiguredAt: null,
        stripeCustomerConfigured: true,
      },
      stripeIdentity: { environment: "test", livemode: false },
      wallet: {
        autoTopUpAmountMicroUsd: 1_000_000,
        autoTopUpEnabled: true,
        balanceMicroUsd: 9_000_000,
        lowBalanceAlertMicroUsd: 100_000,
        testBalanceMicroUsd: 25_000,
      },
    });

    expect(visibility).toMatchObject({
      blocker_reason: null,
      current_status: "ready_to_attempt",
      stripe_configured: true,
    });
  });

  it("fails settings and auto top-up readiness closed without a Stripe identity", () => {
    const wallet = {
      autoTopUpAmountMicroUsd: 1_000_000,
      autoTopUpEnabled: true,
      balanceMicroUsd: 25_000,
      lowBalanceAlertMicroUsd: 100_000,
      testBalanceMicroUsd: 9_000_000,
    };
    const paymentMethod = {
      paymentMethodConfigured: true,
      paymentMethodConfiguredAt: null,
      stripeCustomerConfigured: true,
    };
    const visibility = buildAutoTopUpVisibility({
      latestAutoTopUp: null,
      latestAutoTopUpAttempt: null,
      paymentMethod,
      stripeIdentity: null,
      wallet,
    });
    const observability = buildBillingSettingsObservability(
      { ...wallet, id: "wallet_1" },
      paymentMethod,
      visibility,
      null,
    );

    expect(visibility).toMatchObject({
      blocker_reason: "stripe_not_configured",
      current_status: "blocked",
      stripe_configured: false,
    });
    expect(observability.stripeCheckoutConfigured).toBe(false);
    expect(observability.autoTopUpReadiness).toBe("stripe_not_configured");
  });

  it("updates the selected balance and writes its ledger row in order", async () => {
    const calls: string[] = [];
    const result = await executeIdempotentCreditMutation(
      { billingEnvironment: "live", externalId: "stripe:live:checkout:cs_1" },
      {
        lockWallet: async () => {
          calls.push("lock");
          return { balanceMicroUsd: 10, testBalanceMicroUsd: 20 };
        },
        findExisting: async () => {
          calls.push("claim");
          return false;
        },
        updateBalance: async () => {
          calls.push("update");
          return 30;
        },
        insertLedger: async (balance) => {
          calls.push(`ledger:${balance}`);
        },
      },
    );
    expect(calls).toEqual(["lock", "claim", "update", "ledger:30"]);
    expect(result.balanceMicroUsd).toBe(30);
  });
});
