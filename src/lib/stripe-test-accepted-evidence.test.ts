import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { validateStripeTestAcceptedEvidence } from "./stripe-test-accepted-evidence";

const NOW = "2026-09-26T11:00:00Z";
const SUBJECT_DIGEST_DOMAIN =
  "ai-gateway/stripe-test-accepted-evidence/subject/v1";

function subjectDigest(evidence: Record<string, unknown>) {
  const canonicalSubject = [
    ["schema", evidence.schema],
    ["stage", evidence.stage],
    ["environment", evidence.environment],
    ["capability", evidence.capability],
    ["evidence_origin", evidence.evidence_origin],
    ["synthetic", evidence.synthetic],
    ["evidence_id", evidence.evidence_id],
    ["preparation_scope_digest", evidence.preparation_scope_digest],
    ["account_ref", evidence.account_ref],
    ["workspace_ref", evidence.workspace_ref],
    ["customer_ref", evidence.customer_ref],
    ["payment_method_ref", evidence.payment_method_ref],
    ["reviewed_application_revision", evidence.reviewed_application_revision],
    ["executed_application_revision", evidence.executed_application_revision],
    ["environment_verified", evidence.environment_verified],
    ["account_verified", evidence.account_verified],
    [
      "customer_payment_method_relationship_verified",
      evidence.customer_payment_method_relationship_verified,
    ],
    ["saved_card_consent_verified", evidence.saved_card_consent_verified],
    ["livemode", evidence.livemode],
    ["checkout_result", evidence.checkout_result],
    ["save_card_result", evidence.save_card_result],
    ["off_session_charge_result", evidence.off_session_charge_result],
    ["order_attribution_verified", evidence.order_attribution_verified],
    ["ledger_attribution_verified", evidence.ledger_attribution_verified],
    ["idempotent_replay_verified", evidence.idempotent_replay_verified],
    ["concurrency_verified", evidence.concurrency_verified],
    ["recovery_verified", evidence.recovery_verified],
    ["rollback_result", evidence.rollback_result],
    ["acceptance_completed", evidence.acceptance_completed],
    ["currency", evidence.currency],
    ["threshold_micro_usd", evidence.threshold_micro_usd],
    ["starting_balance_micro_usd", evidence.starting_balance_micro_usd],
    ["top_up_amount_micro_usd", evidence.top_up_amount_micro_usd],
    ["ending_balance_micro_usd", evidence.ending_balance_micro_usd],
    ["authorization_window_starts_at", evidence.authorization_window_starts_at],
    ["authorization_window_ends_at", evidence.authorization_window_ends_at],
    ["completed_at", evidence.completed_at],
    ["expires_at", evidence.expires_at],
    ["operator_ref", evidence.operator_ref],
    ["reviewer_ref", evidence.reviewer_ref],
    ["rollback_owner_ref", evidence.rollback_owner_ref],
    ["authorization_ref", evidence.authorization_ref],
    ["evidence_destination_ref", evidence.evidence_destination_ref],
  ] as const;

  return `sha256:${createHash("sha256")
    .update(`${SUBJECT_DIGEST_DOMAIN}\n${JSON.stringify(canonicalSubject)}`, "utf8")
    .digest("hex")}`;
}

function validEvidence() {
  const evidence: Record<string, unknown> = {
    schema: "ai_gateway.stripe_test_accepted_evidence.v1",
    stage: "accepted_test",
    environment: "test",
    capability: "saved-card-off-session",
    evidence_origin: "operator_reviewed_store",
    synthetic: false,
    evidence_id: "stripe:test:evidence:v1:abcdefghijklmnopqrstuvwx",
    preparation_scope_digest:
      "sha256:123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0",
    account_ref: "agw:stripe:test:account:v1:abcdefghijklmnop",
    workspace_ref: "agw:workspace:test:v1:bcdefghijklmnopq",
    customer_ref: "agw:stripe:test:customer:v1:cdefghijklmnopqr",
    payment_method_ref:
      "agw:stripe:test:payment-method:v1:defghijklmnopqrs",
    reviewed_application_revision:
      "0123456789abcdef0123456789abcdef01234567",
    executed_application_revision:
      "0123456789abcdef0123456789abcdef01234567",
    environment_verified: true,
    account_verified: true,
    customer_payment_method_relationship_verified: true,
    saved_card_consent_verified: true,
    livemode: false,
    checkout_result: "succeeded",
    save_card_result: "succeeded",
    off_session_charge_result: "succeeded",
    order_attribution_verified: true,
    ledger_attribution_verified: true,
    idempotent_replay_verified: true,
    concurrency_verified: true,
    recovery_verified: true,
    rollback_result: "auto_top_up_disabled",
    acceptance_completed: true,
    currency: "usd",
    threshold_micro_usd: 5_000_000,
    starting_balance_micro_usd: 1_000_000,
    top_up_amount_micro_usd: 10_000_000,
    ending_balance_micro_usd: 11_000_000,
    authorization_window_starts_at: "2026-09-26T10:00:00Z",
    authorization_window_ends_at: "2026-09-26T10:45:00Z",
    completed_at: "2026-09-26T10:30:00Z",
    expires_at: "2026-09-27T10:30:00Z",
    operator_ref: "actor:operator:v1:efghijklmnopqrst",
    reviewer_ref: "actor:reviewer:v1:fghijklmnopqrstu",
    rollback_owner_ref: "actor:rollback:v1:ghijklmnopqrstuv",
    authorization_ref: "task:authorization:v1:hijklmnopqrstuvw",
    evidence_destination_ref: "artifact:stripe-test:v1:ijklmnopqrstuvwx",
  };
  evidence.subject_digest = subjectDigest(evidence);
  return evidence;
}

function validate(input: unknown = validEvidence()) {
  return validateStripeTestAcceptedEvidence(input, { now: NOW });
}

describe("validateStripeTestAcceptedEvidence", () => {
  it("accepts a closed, completed Stripe TEST evidence artifact without making it a runtime trust root", () => {
    const input = validEvidence();
    const result = validate(input);

    expect(result).toEqual({
      valid: true,
      issues: [],
      evidence: {
        schema: "ai_gateway.stripe_test_accepted_evidence.v1",
        stage: "accepted_test",
        environment: "test",
        capability: "saved-card-off-session",
        acceptance_completed: true,
        runtime_trusted: false,
        completed_reference: null,
        evidence_id: "[redacted]",
        preparation_scope_digest:
          "sha256:123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0",
        reviewed_application_revision:
          "0123456789abcdef0123456789abcdef01234567",
        executed_application_revision:
          "0123456789abcdef0123456789abcdef01234567",
        currency: "usd",
        threshold_micro_usd: 5_000_000,
        starting_balance_micro_usd: 1_000_000,
        top_up_amount_micro_usd: 10_000_000,
        ending_balance_micro_usd: 11_000_000,
        authorization_window_starts_at: "2026-09-26T10:00:00Z",
        authorization_window_ends_at: "2026-09-26T10:45:00Z",
        completed_at: "2026-09-26T10:30:00Z",
        expires_at: "2026-09-27T10:30:00Z",
        subject_digest: input.subject_digest,
        references: {
          account: "[redacted]",
          workspace: "[redacted]",
          customer: "[redacted]",
          payment_method: "[redacted]",
          authorization: "[redacted]",
          evidence_destination: "[redacted]",
        },
        actors: {
          operator: "[redacted]",
          reviewer: "[redacted]",
          rollback_owner: "[redacted]",
        },
        verification: {
          environment: true,
          account: true,
          customer_payment_method_relationship: true,
          saved_card_consent: true,
          livemode: false,
        },
        results: {
          checkout: "succeeded",
          save_card: "succeeded",
          off_session_charge: "succeeded",
          order_attribution: true,
          ledger_attribution: true,
          idempotent_replay: true,
          concurrency: true,
          recovery: true,
          rollback: "auto_top_up_disabled",
        },
      },
    });

    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.issues)).toBe(true);
    expect(Object.isFrozen(result.evidence)).toBe(true);
    expect(Object.isFrozen(result.evidence?.references)).toBe(true);
    expect(Object.isFrozen(result.evidence?.actors)).toBe(true);
    expect(Object.isFrozen(result.evidence?.verification)).toBe(true);
    expect(Object.isFrozen(result.evidence?.results)).toBe(true);

    const serialized = JSON.stringify(result);
    for (const field of [
      "account_ref",
      "workspace_ref",
      "customer_ref",
      "payment_method_ref",
      "operator_ref",
      "reviewer_ref",
      "rollback_owner_ref",
      "authorization_ref",
      "evidence_destination_ref",
      "evidence_id",
    ] as const) {
      expect(serialized).not.toContain(input[field]);
    }
  });

  it.each([
    ["schema", "ai_gateway.stripe_test_acceptance_bootstrap.v1"],
    ["stage", "prepared_not_executed"],
    ["environment", "live"],
    ["capability", "native-checkout"],
    ["evidence_origin", "self_asserted"],
    ["synthetic", true],
  ] as const)("rejects an invalid %s discriminator", (field, value) => {
    expect(validate({ ...validEvidence(), [field]: value })).toMatchObject({
      valid: false,
      evidence: null,
    });
  });

  it("rejects missing, extra, accessor, proxy, array, and null inputs", () => {
    const missing = validEvidence() as Record<string, unknown>;
    delete missing.customer_ref;
    let getterCalled = false;
    const accessor = validEvidence();
    Object.defineProperty(accessor, "customer_ref", {
      enumerable: true,
      get() {
        getterCalled = true;
        return "agw:stripe:test:customer:v1:cdefghijklmnopqr";
      },
    });

    for (const input of [
      { ...validEvidence(), secret: "sk_test_must_not_echo" },
      missing,
      accessor,
      new Proxy(validEvidence(), {}),
      [],
      null,
    ]) {
      const result = validate(input);
      expect(result).toMatchObject({ valid: false, evidence: null });
      expect(Object.isFrozen(result)).toBe(true);
      expect(Object.isFrozen(result.issues)).toBe(true);
    }
    expect(getterCalled).toBe(false);
  });

  it.each([
    ["reviewed_application_revision", "not-a-revision"],
    ["executed_application_revision", "not-a-revision"],
    [
      "executed_application_revision",
      "1123456789abcdef0123456789abcdef01234567",
    ],
  ] as const)("rejects an invalid or mismatched %s", (field, value) => {
    expect(validate({ ...validEvidence(), [field]: value })).toMatchObject({
      valid: false,
      evidence: null,
    });
  });

  it.each([
    ["account_ref", "acct_123"],
    ["workspace_ref", "agw:workspace:live:v1:bcdefghijklmnopq"],
    ["customer_ref", "cus_123"],
    ["payment_method_ref", "pm_123"],
    ["operator_ref", "operator@example.com"],
    ["reviewer_ref", "fixture:reviewer"],
    ["rollback_owner_ref", "simulation:rollback"],
    ["authorization_ref", "stripe:test:prepared:saved-card-off-session:v1:abc"],
    ["evidence_destination_ref", "synthetic:evidence"],
  ] as const)("rejects unsafe or non-test alias %s without echoing it", (field, value) => {
    const result = validate({ ...validEvidence(), [field]: value });
    expect(result).toMatchObject({ valid: false, evidence: null });
    expect(JSON.stringify(result)).not.toContain(value);
  });

  it.each([
    ["evidence_id", "stripe:test:prepared:saved-card-off-session:v1:abc"],
    ["evidence_id", "stripe:live:evidence:v1:abcdefghijklmnopqrstuvwx"],
    ["preparation_scope_digest", "sha256:short"],
    [
      "preparation_scope_digest",
      "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    ],
  ] as const)("rejects invalid or unbound evidence identity field %s", (field, value) => {
    const input = { ...validEvidence(), [field]: value };
    input.subject_digest = subjectDigest(input);
    expect(validate(input)).toMatchObject({ valid: false, evidence: null });
  });

  it.each([
    ["environment_verified", false],
    ["account_verified", false],
    ["customer_payment_method_relationship_verified", false],
    ["saved_card_consent_verified", false],
    ["livemode", true],
    ["checkout_result", "failed"],
    ["save_card_result", "not_run"],
    ["off_session_charge_result", "requires_action"],
    ["order_attribution_verified", false],
    ["ledger_attribution_verified", false],
    ["idempotent_replay_verified", false],
    ["concurrency_verified", false],
    ["recovery_verified", false],
    ["rollback_result", "not_run"],
    ["acceptance_completed", false],
  ] as const)("rejects incomplete or unsafe result %s", (field, value) => {
    expect(validate({ ...validEvidence(), [field]: value })).toMatchObject({
      valid: false,
      evidence: null,
    });
  });

  it.each([
    ["currency", "eur"],
    ["starting_balance_micro_usd", -1],
    ["top_up_amount_micro_usd", 0],
    ["ending_balance_micro_usd", 10_000_000],
    ["threshold_micro_usd", 11_000_000],
    ["top_up_amount_micro_usd", 10_000_001],
  ] as const)("rejects invalid balance arithmetic in %s", (field, value) => {
    expect(validate({ ...validEvidence(), [field]: value })).toMatchObject({
      valid: false,
      evidence: null,
    });
  });

  it.each([
    ["authorization_window_starts_at", "2026-09-26T10:00:00+00:00"],
    ["authorization_window_ends_at", "2026-09-26T10:45:00+00:00"],
    ["authorization_window_starts_at", "2026-09-26T10:31:00Z"],
    ["authorization_window_ends_at", "2026-09-26T10:29:59Z"],
    ["authorization_window_starts_at", "2026-09-26T10:46:00Z"],
    ["completed_at", "2026-09-26T10:30:00+00:00"],
    ["completed_at", "2026-09-26T11:00:01Z"],
    ["expires_at", "2026-09-26T10:30:00Z"],
    ["expires_at", "2026-09-26T10:59:59Z"],
    ["expires_at", "2026-10-04T10:30:01Z"],
  ] as const)("rejects invalid, future, expired, or overlong timestamp %s", (field, value) => {
    const input = { ...validEvidence(), [field]: value };
    input.subject_digest = subjectDigest(input);
    expect(validate(input)).toMatchObject({
      valid: false,
      evidence: null,
    });
  });

  it.each([
    "sha256:short",
    "sha256:0123456789ABCDEF0123456789abcdef0123456789abcdef0123456789abcdef",
    "sha256:0000000000000000000000000000000000000000000000000000000000000000",
    "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "stripe:test:prepared:saved-card-off-session:v1:0123456789abcdef",
    "synthetic:sha256:0123456789abcdef",
  ])("rejects an invalid, repeated, or prepared/synthetic digest %s", (subjectDigestValue) => {
    const result = validate({
      ...validEvidence(),
      subject_digest: subjectDigestValue,
    });
    expect(result).toMatchObject({ valid: false, evidence: null });
    expect(JSON.stringify(result)).not.toContain(subjectDigestValue);
  });

  it.each([
    ["evidence_id", "stripe:test:evidence:v1:bcdefghijklmnopqrstuvwxy"],
    ["workspace_ref", "agw:workspace:test:v1:cdefghijklmnopqrs"],
    ["authorization_window_starts_at", "2026-09-26T10:01:00Z"],
    ["completed_at", "2026-09-26T10:29:59Z"],
    ["operator_ref", "actor:operator:v1:ijklmnopqrstuvwx"],
  ] as const)("rejects %s tampering when subject_digest is not recomputed", (field, value) => {
    expect(validate({ ...validEvidence(), [field]: value })).toMatchObject({
      valid: false,
      evidence: null,
    });
  });

  it("computes subject_digest from a strict domain-separated canonical subject independent of input key order", () => {
    const input = validEvidence();
    const reordered = Object.fromEntries(Object.entries(input).reverse());

    expect(subjectDigest(reordered)).toBe(input.subject_digest);
    expect(validate(reordered)).toMatchObject({
      valid: true,
      evidence: {
        runtime_trusted: false,
        completed_reference: null,
        subject_digest: input.subject_digest,
      },
    });
  });

  it("accepts a recomputed digest after a valid subject change but still does not create runtime trust", () => {
    const input: Record<string, unknown> = {
      ...validEvidence(),
      authorization_window_starts_at: "2026-09-26T09:59:00Z",
    };
    input.subject_digest = subjectDigest(input);

    expect(validate(input)).toMatchObject({
      valid: true,
      evidence: {
        runtime_trusted: false,
        completed_reference: null,
        subject_digest: input.subject_digest,
      },
    });
  });

  it("never converts accepted JSON into a completed runtime reference", () => {
    const result = validate(validEvidence());
    expect(result).toMatchObject({
      valid: true,
      evidence: {
        runtime_trusted: false,
        completed_reference: null,
      },
    });
    expect(JSON.stringify(result)).not.toMatch(
      /stripe:acceptance:test:saved-card-off-session:v1:/,
    );
  });
});
