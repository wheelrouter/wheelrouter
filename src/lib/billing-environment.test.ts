import { describe, expect, it } from "vitest";

import {
  assertStripeObjectEnvironment,
  buildBillingEnvironmentScopedId,
  resolveStripeAdjustmentUserId,
  requireStripeAdjustmentUserId,
  resolveBillingBalanceView,
  resolveStripeBillingIdentity,
} from "#/lib/billing-environment";

describe("billing environment identity", () => {
  it("fails closed for missing, invalid, and inconsistent Stripe configuration", () => {
    expect(resolveStripeBillingIdentity({})).toBeNull();
    expect(() =>
      resolveStripeBillingIdentity({ secretKey: "sk_test_example" }),
    ).toThrow("configured together");
    expect(() =>
      resolveStripeBillingIdentity({
        environment: "live",
        secretKey: "sk_test_example",
      }),
    ).toThrow("does not match");
    expect(() =>
      resolveStripeBillingIdentity({
        environment: "sandbox",
        secretKey: "sk_test_example",
      }),
    ).toThrow('exactly "test" or "live"');
  });

  it("rejects wrong-mode events and checkout metadata before accounting", () => {
    const testIdentity = resolveStripeBillingIdentity({
      environment: "test",
      secretKey: "sk_test_example",
    });
    expect(testIdentity).not.toBeNull();
    expect(() =>
      assertStripeObjectEnvironment(testIdentity!, { livemode: true }),
    ).toThrow("object mode");
    expect(() =>
      assertStripeObjectEnvironment(testIdentity!, {
        livemode: false,
        metadata: { billingEnvironment: "live" },
      }),
    ).toThrow("metadata");
  });

  it("keeps duplicate, out-of-order, and cross-mode replay keys in one mode domain", () => {
    const checkout = "cs_shared";
    const testFirst = buildBillingEnvironmentScopedId("test", checkout);
    const testRetry = buildBillingEnvironmentScopedId("test", checkout);
    const liveReplay = buildBillingEnvironmentScopedId("live", checkout);

    expect(testRetry).toBe(testFirst);
    expect(liveReplay).not.toBe(testFirst);
    expect(
      ["charge:pi_shared", "checkout:cs_shared"].map((id) =>
        buildBillingEnvironmentScopedId("test", id),
      ),
    ).toEqual(["stripe:test:charge:pi_shared", "stripe:test:checkout:cs_shared"]);
  });

  it("uses signed Stripe metadata when a refund arrives before its checkout ledger row", () => {
    expect(
      resolveStripeAdjustmentUserId({
        ledgerUserId: null,
        metadataUserId: "user_from_payment_intent",
      }),
    ).toBe("user_from_payment_intent");
    expect(
      resolveStripeAdjustmentUserId({
        ledgerUserId: "user_from_ledger",
        metadataUserId: "user_from_payment_intent",
      }),
    ).toBe("user_from_ledger");
    expect(resolveStripeAdjustmentUserId({})).toBeNull();
    expect(() => requireStripeAdjustmentUserId({}, "refund re_1")).toThrow(
      "pending its payment ledger entry",
    );
  });

  it("uses only the active mode balance for settings and readiness", () => {
    const wallet = { balanceMicroUsd: 9_000_000, testBalanceMicroUsd: 75_000 };
    expect(resolveBillingBalanceView(null, wallet)).toEqual({
      balanceMicroUsd: 9_000_000,
      billingEnvironment: "live",
      stripeConfigured: false,
    });
    expect(
      resolveBillingBalanceView(
        { environment: "test", livemode: false },
        wallet,
      ),
    ).toEqual({
      balanceMicroUsd: 75_000,
      billingEnvironment: "test",
      stripeConfigured: true,
    });
  });
});
