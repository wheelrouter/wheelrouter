import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_AUTHORIZATION,
  createStripeTestAcceptanceBootstrap,
} from "#/lib/stripe-test-acceptance-bootstrap";

function validInput() {
  return {
    enabled: true,
    authorization: STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_AUTHORIZATION,
    environment: "test",
    account_ref: "agw:stripe:test:account:v1:abcdefghijklmnop",
    workspace_ref: "agw:workspace:test:v1:bcdefghijklmnopq",
    customer_ref: "agw:stripe:test:customer:v1:cdefghijklmnopqr",
    payment_method_ref: "agw:stripe:test:payment-method:v1:defghijklmnopqrs",
    threshold_micro_usd: 5_000_000,
    amount_micro_usd: 10_000_000,
    window_starts_at: "2026-09-26T10:00:00Z",
    window_ends_at: "2026-09-26T10:30:00Z",
    now: "2026-09-26T10:15:00Z",
    operator: "billing-operator",
    rollback_owner: "rollback-owner",
    reviewed_application_revision: "0123456789abcdef0123456789abcdef01234567",
    currency: "usd",
    starting_balance_micro_usd: 1_000_000,
    authorization_ref: "task:authorization:v1:abcdefghijklmnop",
    evidence_destination_ref: "artifact:stripe-test:v1:bcdefghijklmnopq",
    rollback_result: "not_run",
  };
}

function bootstrap(input: unknown = validInput()) {
  return createStripeTestAcceptanceBootstrap(input, {
    nonce: () => "0123456789abcdef0123456789abcdef",
  });
}

describe("createStripeTestAcceptanceBootstrap", () => {
  it("builds only a redacted, non-executable preparation plan", () => {
    const input = validInput();
    const result = bootstrap(input);

    expect(result).toEqual({
      accepted: true,
      issues: [],
      plan: {
        schema: "ai_gateway.stripe_test_acceptance_bootstrap.v1",
        status: "prepared_not_executed",
        executable: false,
        acceptance_completed: false,
        off_session_eligible: false,
        environment_claimed: "test",
        environment_verified: false,
        stripe_operations_performed: false,
        network_operations: false,
        database_operations: false,
        configuration_mutations: false,
        authorization_verified: false,
        revision_verified: false,
        rollback_verified: false,
        prepared_ref:
          "stripe:test:prepared:saved-card-off-session:v1:0123456789abcdef0123456789abcdef",
        scope_digest: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
        references: {
          account: "[redacted]",
          workspace: "[redacted]",
          customer: "[redacted]",
          payment_method: "[redacted]",
        },
        blockers: [
          "stripe_mode_unverified",
          "stripe_relationships_unverified",
          "saved_card_consent_unverified",
          "acceptance_not_completed",
          "current_task_authorization_unverified",
          "auto_top_up_disabled_unverified",
        ],
        reviewed_application_revision:
          "0123456789abcdef0123456789abcdef01234567",
        currency: "usd",
        starting_balance_micro_usd: 1_000_000,
        expected_post_top_up_balance_micro_usd: 11_000_000,
        authorization_ref: "[redacted]",
        evidence_destination_ref: "[redacted]",
        rollback_result: "not_run",
        threshold_micro_usd: 5_000_000,
        amount_micro_usd: 10_000_000,
        window: {
          starts_at: "2026-09-26T10:00:00Z",
          ends_at: "2026-09-26T10:30:00Z",
        },
        operator: "[redacted]",
        rollback_owner: "[redacted]",
      },
    });

    const serialized = JSON.stringify(result);
    for (const value of [
      input.authorization,
      input.account_ref,
      input.workspace_ref,
      input.customer_ref,
      input.payment_method_ref,
      input.operator,
      input.rollback_owner,
      input.authorization_ref,
      input.evidence_destination_ref,
    ]) {
      expect(serialized).not.toContain(value);
    }
  });

  it.each([
    ["enabled", false],
    ["authorization", "prepare"],
    ["environment", "live"],
    ["account_ref", "acct_123456789"],
    ["workspace_ref", "fixture:workspace-1"],
    ["customer_ref", "cus_123456789"],
    ["payment_method_ref", "pm_123456789"],
    ["payment_method_ref", "4242 4242 4242 4242"],
    ["operator", "operator@example.com"],
    ["rollback_owner", "sk_live_secret"],
    [
      "reviewed_application_revision",
      "ABCDEF0123456789abcdef0123456789abcdef01",
    ],
    ["currency", "eur"],
    ["authorization_ref", "task:authorization:v1:too-short"],
    ["evidence_destination_ref", "artifact:stripe-test:v1:too-short"],
    ["rollback_result", "completed"],
    ["amount_micro_usd", 1_000_001],
    ["threshold_micro_usd", -1],
    ["now", "2026-09-26T11:00:00Z"],
  ] as const)("rejects unsafe %s without echoing it", (field, value) => {
    const result = bootstrap({ ...validInput(), [field]: value });
    expect(result.accepted).toBe(false);
    expect(result.plan).toBeNull();
    if (typeof value === "string") {
      expect(JSON.stringify(result)).not.toContain(value);
    }
  });

  it("rejects extra, missing, accessor, proxy, and unsafe nonce inputs", () => {
    const missing = validInput() as Record<string, unknown>;
    delete missing.customer_ref;
    let getterCalled = false;
    const accessor = validInput();
    Object.defineProperty(accessor, "customer_ref", {
      enumerable: true,
      get() {
        getterCalled = true;
        return "agw:stripe:test:customer:v1:cdefghijklmnopqr";
      },
    });

    for (const input of [
      { ...validInput(), secret: "sk_test_secret" },
      missing,
      accessor,
      new Proxy(validInput(), {}),
    ]) {
      expect(bootstrap(input)).toMatchObject({ accepted: false, plan: null });
    }
    expect(getterCalled).toBe(false);
    expect(
      createStripeTestAcceptanceBootstrap(validInput(), {
        nonce: () => "stripe:test:accepted:not-allowed",
      }),
    ).toMatchObject({ accepted: false, plan: null });
  });

  it("has no Stripe, database, environment, filesystem, or network capability", () => {
    const source = readFileSync(
      new URL("./stripe-test-acceptance-bootstrap.ts", import.meta.url),
      "utf8",
    );

    expect(source).not.toMatch(/from ['"](?:stripe|@stripe\/stripe-js|#\/db)/);
    expect(source).not.toMatch(/node:(?:fs|child_process|http|https|net|tls)/);
    expect(source).not.toMatch(
      /process\.env|\bfetch\s*\(|XMLHttpRequest|WebSocket/,
    );
  });

  it("pins the exact one-time preparation-only authorization phrase", () => {
    expect(STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_AUTHORIZATION).toBe(
      "AUTHORIZE STRIPE TEST BOOTSTRAP PREPARATION ONLY - NO NETWORK, NO STRIPE OPERATION, NO DATABASE WRITE, NO CONFIG ENABLEMENT",
    );
  });

  it.each([undefined, null, {}, []])(
    "is off by default and returns a null plan for %o",
    (input) => {
      const result = createStripeTestAcceptanceBootstrap(input, {
        nonce: () => "0123456789abcdef0123456789abcdef",
      });
      expect(result).toMatchObject({ accepted: false, plan: null });
    },
  );

  it.each([
    ["account_ref", "agw:stripe:live:account:v1:abcdefghijklmnop"],
    ["account_ref", "fixture:account:abcdefghijklmnop"],
    ["customer_ref", "simulation:customer:abcdefghijklmnop"],
    ["payment_method_ref", "synthetic:payment-method:abcdefghijklmnop"],
    ["account_ref", "sk_test_do-not-disclose"],
    ["customer_ref", "operator@example.com"],
    ["payment_method_ref", "https://dashboard.stripe.test/payment-method"],
  ] as const)(
    "rejects forbidden raw/live/fixture/simulation/synthetic %s input",
    (field, value) => {
      const result = bootstrap({ ...validInput(), [field]: value });
      expect(result).toMatchObject({ accepted: false, plan: null });
      expect(JSON.stringify(result)).not.toContain(value);
    },
  );

  it("allows exactly one workspace and rejects a second workspace field", () => {
    expect(bootstrap(validInput()).accepted).toBe(true);
    expect(
      bootstrap({
        ...validInput(),
        second_workspace_ref: "agw:workspace:test:v1:efghijklmnopqrst",
      }),
    ).toMatchObject({ accepted: false, plan: null });
  });

  it.each([
    ["threshold_micro_usd", 10_000_000_001],
    ["threshold_micro_usd", 0.5],
    ["amount_micro_usd", 0],
    ["amount_micro_usd", 1_000_000_001],
  ] as const)("rejects out-of-bounds money in %s", (field, value) => {
    expect(bootstrap({ ...validInput(), [field]: value })).toMatchObject({
      accepted: false,
      plan: null,
    });
  });

  it.each([
    [
      "an overflowing expected post-top-up balance",
      {
        starting_balance_micro_usd: Number.MAX_SAFE_INTEGER,
        threshold_micro_usd: Number.MAX_SAFE_INTEGER,
      },
    ],
    [
      "an expected post-top-up balance equal to the threshold",
      {
        starting_balance_micro_usd: 0,
        amount_micro_usd: 5_000_000,
      },
    ],
  ])("rejects %s", (_name, overrides) => {
    expect(bootstrap({ ...validInput(), ...overrides })).toMatchObject({
      accepted: false,
      plan: null,
    });
  });

  it.each([
    [
      "2026-09-26T10:00:00+00:00",
      "2026-09-26T10:30:00Z",
      "2026-09-26T10:15:00Z",
    ],
    ["2026-09-26T10:00:00Z", "2026-09-26T11:00:01Z", "2026-09-26T10:15:00Z"],
    ["2026-09-26T10:00:00Z", "2026-09-26T10:30:00Z", "2026-09-26T09:59:59Z"],
    ["2026-09-26T10:00:00Z", "2026-09-26T10:30:00Z", "2026-09-26T10:30:01Z"],
  ])(
    "rejects a non-UTC, over-one-hour, or non-containing window",
    (windowStartsAt, windowEndsAt, now) => {
      expect(
        bootstrap({
          ...validInput(),
          window_starts_at: windowStartsAt,
          window_ends_at: windowEndsAt,
          now,
        }),
      ).toMatchObject({ accepted: false, plan: null });
    },
  );

  it("uses the injected nonce only in a non-runtime prepared reference", () => {
    const result = bootstrap(validInput());
    expect(result.accepted).toBe(true);
    expect(result.plan).toMatchObject({
      status: "prepared_not_executed",
      executable: false,
      acceptance_completed: false,
      off_session_eligible: false,
      prepared_ref:
        "stripe:test:prepared:saved-card-off-session:v1:0123456789abcdef0123456789abcdef",
    });
    expect(result.plan).not.toHaveProperty("acceptance_ref");
    expect(result.plan?.prepared_ref).not.toMatch(/^stripe-test-acceptance:/);
  });

  it("returns a deterministic sha256 digest bound to the reviewed scope", () => {
    const first = bootstrap(validInput());
    const repeated = bootstrap(validInput());
    const changed = bootstrap({
      ...validInput(),
      reviewed_application_revision: "1123456789abcdef0123456789abcdef01234567",
    });

    expect(first.accepted).toBe(true);
    expect(first.plan?.scope_digest).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(repeated.plan?.scope_digest).toBe(first.plan?.scope_digest);
    expect(changed.plan?.scope_digest).not.toBe(first.plan?.scope_digest);
  });
});
