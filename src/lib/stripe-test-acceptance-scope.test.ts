import { describe, expect, it } from "vitest";

import {
  createStripeTestAcceptanceScope,
  STRIPE_TEST_ACCEPTANCE_ISSUES,
  STRIPE_TEST_ACCEPTANCE_LIMITS,
} from "./stripe-test-acceptance-scope";

function validInput(): Record<string, unknown> {
  return {
    simulated: true,
    environment: "test",
    secret_key_prefix: "sk_test_",
    publishable_key_prefix: "pk_test_",
    account_ref: "fixture:acceptance-account-01",
    workspace_ref: "fixture:acceptance-workspace-01",
    threshold_micro_usd: 5_000_000,
    amount_micro_usd: 10_000_000,
    window_starts_at: "2026-09-26T10:00:00Z",
    window_ends_at: "2026-09-26T10:30:00Z",
    now: "2026-09-26T10:15:00Z",
    operator: "billing-operator",
    rollback_owner: "rollback-owner",
  };
}

describe("createStripeTestAcceptanceScope", () => {
  it("returns a deeply frozen, redacted simulation scope", () => {
    const result = createStripeTestAcceptanceScope(validInput());

    expect(result).toEqual({
      accepted: true,
      issues: [],
      scope: {
        schema: "ai_gateway.stripe_test_acceptance_scope.v1",
        simulated: true,
        environment: "test",
        credential_mode: "test-prefix-markers-only",
        account_ref: "[redacted-account]",
        workspace_ref: "[redacted-workspace]",
        threshold_micro_usd: 5_000_000,
        amount_micro_usd: 10_000_000,
        window: {
          starts_at: "2026-09-26T10:00:00Z",
          ends_at: "2026-09-26T10:30:00Z",
          evaluated_at: "2026-09-26T10:15:00Z",
        },
        operator: "[redacted-operator]",
        rollback_owner: "[redacted-rollback-owner]",
      },
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.issues)).toBe(true);
    expect(result.scope && Object.isFrozen(result.scope)).toBe(true);
    expect(result.scope && Object.isFrozen(result.scope.window)).toBe(true);
    expect(JSON.stringify(result)).not.toContain("acceptance-account-01");
    expect(JSON.stringify(result)).not.toContain("billing-operator");
  });

  it.each([false, undefined, "true", 1])(
    "requires simulated=true: %o",
    simulated => {
      const input = validInput();
      input.simulated = simulated;
      expect(createStripeTestAcceptanceScope(input).issues).toContain(
        STRIPE_TEST_ACCEPTANCE_ISSUES.simulationRequired,
      );
    },
  );

  it.each(["live", "production", "TEST", undefined])(
    "rejects non-test environment %o",
    environment => {
      const input = validInput();
      input.environment = environment;
      expect(createStripeTestAcceptanceScope(input).issues).toContain(
        STRIPE_TEST_ACCEPTANCE_ISSUES.environmentInvalid,
      );
    },
  );

  it.each([
    ["sk_live_", "pk_test_"],
    ["sk_test_", "pk_live_"],
    ["sk_live_private", "pk_live_public"],
    ["sk_test_private", "pk_test_public"],
    ["rk_live_", "pk_test_"],
  ])("accepts only exact test key-prefix markers", (secretPrefix, publishablePrefix) => {
    const input = validInput();
    input.secret_key_prefix = secretPrefix;
    input.publishable_key_prefix = publishablePrefix;
    const result = createStripeTestAcceptanceScope(input);

    expect(result.issues).toContain(STRIPE_TEST_ACCEPTANCE_ISSUES.keyPrefixInvalid);
    expect(JSON.stringify(result)).not.toContain(secretPrefix);
    expect(JSON.stringify(result)).not.toContain(publishablePrefix);
  });

  it.each([
    ["account_ref", "cus_private123", STRIPE_TEST_ACCEPTANCE_ISSUES.accountRefInvalid],
    ["account_ref", "4242 4242 4242 4242", STRIPE_TEST_ACCEPTANCE_ISSUES.accountRefInvalid],
    ["account_ref", "person@example.com", STRIPE_TEST_ACCEPTANCE_ISSUES.accountRefInvalid],
    ["workspace_ref", "pm_private123", STRIPE_TEST_ACCEPTANCE_ISSUES.workspaceRefInvalid],
    ["workspace_ref", "https://billing.example/workspace", STRIPE_TEST_ACCEPTANCE_ISSUES.workspaceRefInvalid],
    ["workspace_ref", "pending-workspace", STRIPE_TEST_ACCEPTANCE_ISSUES.workspaceRefInvalid],
    ["workspace_ref", "acct_real-looking", STRIPE_TEST_ACCEPTANCE_ISSUES.workspaceRefInvalid],
    ["account_ref", "550e8400-e29b-41d4-a716-446655440000", STRIPE_TEST_ACCEPTANCE_ISSUES.accountRefInvalid],
  ] as const)("rejects secret, card, customer, and non-opaque %s", (field, value, issue) => {
    const input = validInput();
    input[field] = value;
    const result = createStripeTestAcceptanceScope(input);

    expect(result.issues).toContain(issue);
    expect(JSON.stringify(result)).not.toContain(value);
  });

  it.each([
    [-1, STRIPE_TEST_ACCEPTANCE_ISSUES.thresholdInvalid],
    [0.5, STRIPE_TEST_ACCEPTANCE_ISSUES.thresholdInvalid],
    [STRIPE_TEST_ACCEPTANCE_LIMITS.thresholdMicroUsd.max + 1, STRIPE_TEST_ACCEPTANCE_ISSUES.thresholdInvalid],
  ] as const)("rejects invalid threshold %o", (threshold, issue) => {
    const input = validInput();
    input.threshold_micro_usd = threshold;
    expect(createStripeTestAcceptanceScope(input).issues).toContain(issue);
  });

  it.each([
    [0, STRIPE_TEST_ACCEPTANCE_ISSUES.amountInvalid],
    [999_999, STRIPE_TEST_ACCEPTANCE_ISSUES.amountInvalid],
    [1_000_001, STRIPE_TEST_ACCEPTANCE_ISSUES.amountInvalid],
    [STRIPE_TEST_ACCEPTANCE_LIMITS.amountMicroUsd.max + 10_000, STRIPE_TEST_ACCEPTANCE_ISSUES.amountInvalid],
  ] as const)("rejects invalid amount %o", (amount, issue) => {
    const input = validInput();
    input.amount_micro_usd = amount;
    expect(createStripeTestAcceptanceScope(input).issues).toContain(issue);
  });

  it.each([
    ["2026-09-26T10:00:00+00:00", "2026-09-26T10:30:00Z"],
    ["2026-09-26T10:00:00Z", "2026-09-26T10:00:00Z"],
    ["2026-09-26T10:30:00Z", "2026-09-26T10:00:00Z"],
    ["2026-09-26T10:00:00Z", "2026-09-26T11:00:01Z"],
    ["2026-02-30T10:00:00Z", "2026-02-30T10:30:00Z"],
  ])("rejects invalid or unbounded UTC window %s to %s", (startsAt, endsAt) => {
    const input = validInput();
    input.window_starts_at = startsAt;
    input.window_ends_at = endsAt;
    expect(createStripeTestAcceptanceScope(input).issues).toContain(
      STRIPE_TEST_ACCEPTANCE_ISSUES.windowInvalid,
    );
  });

  it.each([
    "2026-09-26T09:59:59Z",
    "2026-09-26T10:30:01Z",
    "2026-09-26T10:15:00+00:00",
  ])("rejects evaluation time outside the exact UTC window: %s", now => {
    const input = validInput();
    input.now = now;
    expect(createStripeTestAcceptanceScope(input).issues).toContain(
      STRIPE_TEST_ACCEPTANCE_ISSUES.windowInvalid,
    );
  });

  it.each([
    ["operator", "", STRIPE_TEST_ACCEPTANCE_ISSUES.operatorInvalid],
    ["operator", "operator@example.com", STRIPE_TEST_ACCEPTANCE_ISSUES.operatorInvalid],
    ["rollback_owner", "sk_live_private", STRIPE_TEST_ACCEPTANCE_ISSUES.rollbackOwnerInvalid],
    ["rollback_owner", "pending", STRIPE_TEST_ACCEPTANCE_ISSUES.rollbackOwnerInvalid],
  ] as const)("rejects unsafe %s", (field, value, issue) => {
    const input = validInput();
    input[field] = value;
    expect(createStripeTestAcceptanceScope(input).issues).toContain(issue);
  });

  it("rejects extra or missing fields so secrets and card data cannot enter", () => {
    for (const [field, value] of [
      ["stripe_secret_key", "sk_test_private"],
      ["card_number", "4242424242424242"],
      ["payment_method", "pm_private123"],
    ] as const) {
      const input = validInput();
      input[field] = value;
      const result = createStripeTestAcceptanceScope(input);
      expect(result.issues).toEqual([STRIPE_TEST_ACCEPTANCE_ISSUES.fieldsInvalid]);
      expect(JSON.stringify(result)).not.toContain(value);
    }

    const missing = validInput();
    delete missing.workspace_ref;
    expect(createStripeTestAcceptanceScope(missing).issues).toEqual([
      STRIPE_TEST_ACCEPTANCE_ISSUES.fieldsInvalid,
    ]);
  });

  it.each([null, [], "scope", new Date(), Object.create({})])(
    "rejects non-ordinary input %o",
    input => {
      expect(createStripeTestAcceptanceScope(input).issues).toEqual([
        STRIPE_TEST_ACCEPTANCE_ISSUES.inputInvalid,
      ]);
    },
  );

  it("rejects proxies and accessors without invoking or echoing them", () => {
    const proxy = new Proxy(validInput(), {
      ownKeys() {
        throw new Error("sk_live_private");
      },
    });
    let invoked = false;
    const accessor = validInput();
    Object.defineProperty(accessor, "account_ref", {
      enumerable: true,
      get() {
        invoked = true;
        return "fixture:acceptance-account-01";
      },
    });

    for (const input of [proxy, accessor]) {
      const result = createStripeTestAcceptanceScope(input);
      expect(result.issues).toEqual([STRIPE_TEST_ACCEPTANCE_ISSUES.inputInvalid]);
      expect(JSON.stringify(result)).not.toContain("private");
    }
    expect(invoked).toBe(false);
  });

  it("returns frozen fixed issue objects and never input values", () => {
    const input = validInput();
    input.environment = "live";
    input.account_ref = "cus_private123";
    const result = createStripeTestAcceptanceScope(input);

    expect(result.accepted).toBe(false);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.issues)).toBe(true);
    for (const issue of result.issues) expect(Object.isFrozen(issue)).toBe(true);
    expect(JSON.stringify(result)).not.toContain("cus_private123");
  });
});
