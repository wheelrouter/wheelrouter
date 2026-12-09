import { createHash, generateKeyPairSync, sign } from "node:crypto";

import { describe, expect, it } from "vitest";

import { composeStripeTestEvidenceVerificationAndConsumption } from "./stripe-test-evidence-verify-consume";

const NOW = "2026-09-26T11:00:00Z";
const REVISION = "0123456789abcdef0123456789abcdef01234567";
const EVIDENCE_ID = "stripe:test:evidence:v1:cdefghijklmnopqrstuvwxyz";
const KEY_ID = "stripe:test:trust-key:v1:abcdefghijklmnopqrstuvwx";
const ISSUER_REF = "stripe:test:issuer:v1:bcdefghijklmnopqrstuvwxy";
const NONCE = "stripe:test:consume-nonce:v1:bcdefghijklmnopqrstuvwxy";
const PURPOSE = "enable_test_saved_card_off_session";
const ACCEPTED_SUBJECT_DOMAIN =
  "ai-gateway/stripe-test-accepted-evidence/subject/v1";
const SIGNATURE_DOMAIN = "ai-gateway/stripe-test-trusted-evidence/signature/v1";

type Write = Readonly<Record<string, unknown>>;
type EvidenceRow = {
  evidence_id: string;
  subject_digest: string;
  reviewed_application_revision: string;
  environment: "test" | "live";
  capability: "saved-card-off-session" | "native-checkout";
  version: number;
  consume_nonce: string;
  consume_purpose: string;
  status: "active" | "consumed" | "revoked" | "superseded";
  expires_at: string;
  consumed_at: string | null;
};

function acceptedSubjectDigest(evidence: Record<string, unknown>) {
  const subject = [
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
    .update(`${ACCEPTED_SUBJECT_DOMAIN}\n${JSON.stringify(subject)}`, "utf8")
    .digest("hex")}`;
}

function acceptedArtifact(overrides: Record<string, unknown> = {}) {
  const artifact: Record<string, unknown> = {
    schema: "ai_gateway.stripe_test_accepted_evidence.v1",
    stage: "accepted_test",
    environment: "test",
    capability: "saved-card-off-session",
    evidence_origin: "operator_reviewed_store",
    synthetic: false,
    evidence_id: EVIDENCE_ID,
    preparation_scope_digest:
      "sha256:123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0",
    account_ref: "agw:stripe:test:account:v1:abcdefghijklmnop",
    workspace_ref: "agw:workspace:test:v1:bcdefghijklmnopq",
    customer_ref: "agw:stripe:test:customer:v1:cdefghijklmnopqr",
    payment_method_ref: "agw:stripe:test:payment-method:v1:defghijklmnopqrs",
    reviewed_application_revision: REVISION,
    executed_application_revision: REVISION,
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
    ...overrides,
  };
  artifact.subject_digest = acceptedSubjectDigest(artifact);
  return artifact;
}

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const PUBLIC_KEY_SPKI = publicKey
  .export({ format: "der", type: "spki" })
  .toString("base64url");

function signaturePayload(envelope: Record<string, unknown>) {
  const subject = [
    ["schema", envelope.schema],
    ["algorithm", envelope.algorithm],
    ["issuer_ref", envelope.issuer_ref],
    ["key_id", envelope.key_id],
    ["environment", envelope.environment],
    ["capability", envelope.capability],
    ["evidence_id", envelope.evidence_id],
    ["subject_digest", envelope.subject_digest],
    ["reviewed_application_revision", envelope.reviewed_application_revision],
    ["issued_at", envelope.issued_at],
    ["expires_at", envelope.expires_at],
  ] as const;
  return Buffer.from(`${SIGNATURE_DOMAIN}\n${JSON.stringify(subject)}`, "utf8");
}

function signedEnvelope(
  artifact: Record<string, unknown>,
  overrides: Record<string, unknown> = {},
) {
  const envelope: Record<string, unknown> = {
    schema: "ai_gateway.stripe_test_trusted_evidence.v1",
    algorithm: "Ed25519",
    issuer_ref: ISSUER_REF,
    key_id: KEY_ID,
    environment: "test",
    capability: "saved-card-off-session",
    evidence_id: artifact.evidence_id,
    subject_digest: artifact.subject_digest,
    reviewed_application_revision: artifact.reviewed_application_revision,
    issued_at: "2026-09-26T10:30:00Z",
    expires_at: "2026-09-27T10:30:00Z",
    ...overrides,
  };
  envelope.signature = sign(null, signaturePayload(envelope), privateKey).toString(
    "base64url",
  );
  return envelope;
}

function registry() {
  return {
    [KEY_ID]: {
      algorithm: "Ed25519",
      issuer_ref: ISSUER_REF,
      environment: "test",
      capability: "saved-card-off-session",
      status: "active",
      public_key_spki_base64url: PUBLIC_KEY_SPKI,
    },
  };
}

function statusSnapshot(
  artifact: Record<string, unknown>,
  overrides: Record<string, unknown> = {},
) {
  return {
    evidence_id: artifact.evidence_id,
    subject_digest: artifact.subject_digest,
    reviewed_application_revision: artifact.reviewed_application_revision,
    status: "active",
    consumed: false,
    version: 7,
    consume_nonce: NONCE,
    expires_at: "2026-09-27T10:30:00Z",
    ...overrides,
  };
}

function evidenceRow(
  artifact: Record<string, unknown>,
  overrides: Partial<EvidenceRow> = {},
): EvidenceRow {
  return {
    evidence_id: artifact.evidence_id as string,
    subject_digest: artifact.subject_digest as string,
    reviewed_application_revision: artifact.reviewed_application_revision as string,
    environment: "test",
    capability: "saved-card-off-session",
    version: 7,
    consume_nonce: NONCE,
    consume_purpose: PURPOSE,
    status: "active",
    expires_at: "2026-09-27T10:30:00Z",
    consumed_at: null,
    ...overrides,
  };
}

class MemoryEvidenceRepository {
  current: EvidenceRow;
  receipts: Write[] = [];
  audits: Write[] = [];
  events: string[] = [];
  transactionCalls = 0;
  failReceipt = false;
  failAudit = false;
  private queue: Promise<void> = Promise.resolve();

  constructor(initial: EvidenceRow) {
    this.current = structuredClone(initial);
  }

  transaction = async <T>(
    callback: (transaction: {
      lockAndRead: (evidenceId: string) => Promise<EvidenceRow | null>;
      compareAndSwapActiveToConsumed: (input: {
        evidence_id: string;
        expected_version: number;
        expected_nonce: string;
        consumed_at: string;
        purpose: string;
      }) => Promise<boolean>;
      insertReceipt: (receipt: Write) => Promise<void>;
      insertAudit: (audit: Write) => Promise<void>;
    }) => Promise<T>,
  ): Promise<T> => {
    this.transactionCalls += 1;
    const previous = this.queue;
    let release = () => {};
    this.queue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;

    const before = structuredClone(this.current);
    const receiptsBefore = structuredClone(this.receipts);
    const auditsBefore = structuredClone(this.audits);
    try {
      const result = await callback({
        lockAndRead: async (evidenceId) => {
          this.events.push(`lock:${evidenceId}`);
          return evidenceId === this.current.evidence_id
            ? structuredClone(this.current)
            : null;
        },
        compareAndSwapActiveToConsumed: async (request) => {
          this.events.push("cas");
          if (
            this.current.evidence_id !== request.evidence_id ||
            this.current.status !== "active" ||
            this.current.version !== request.expected_version ||
            this.current.consume_nonce !== request.expected_nonce ||
            this.current.consume_purpose !== request.purpose
          ) {
            return false;
          }
          this.current.status = "consumed";
          this.current.consumed_at = request.consumed_at;
          this.current.version += 1;
          return true;
        },
        insertReceipt: async (receipt) => {
          this.events.push("receipt");
          if (this.failReceipt) throw new Error("receipt unavailable");
          this.receipts.push(structuredClone(receipt));
        },
        insertAudit: async (audit) => {
          this.events.push("audit");
          if (this.failAudit) throw new Error("audit unavailable");
          this.audits.push(structuredClone(audit));
        },
      });
      release();
      return result;
    } catch (error) {
      this.current = before;
      this.receipts = receiptsBefore;
      this.audits = auditsBefore;
      release();
      throw error;
    }
  };
}

function setup(options: {
  artifact?: Record<string, unknown>;
  envelope?: Record<string, unknown>;
  status?: Record<string, unknown>;
  row?: EvidenceRow;
  consume?: Record<string, unknown>;
  registry?: Record<string, unknown>;
} = {}) {
  const artifact = options.artifact ?? acceptedArtifact();
  const envelope = options.envelope ?? signedEnvelope(artifact);
  const status = options.status ?? statusSnapshot(artifact);
  const repository = new MemoryEvidenceRepository(
    options.row ?? evidenceRow(artifact),
  );
  return {
    artifact,
    envelope,
    status,
    repository,
    run: () =>
      composeStripeTestEvidenceVerificationAndConsumption(envelope, {
        accepted_artifact: artifact,
        now: NOW,
        expected_environment: "test",
        expected_capability: "saved-card-off-session",
        expected_revision: REVISION,
        public_key_registry: options.registry ?? registry(),
        status_snapshot: status,
        expected_version: 7,
        expected_nonce: NONCE,
        purpose: PURPOSE,
        repository,
        ...options.consume,
      }),
  };
}

describe("composeStripeTestEvidenceVerificationAndConsumption", () => {
  it("verifies and atomically consumes the exact signed accepted evidence", async () => {
    const context = setup();

    const result = await context.run();

    expect(result).toEqual({
      ok: true,
      receipt: {
        status: "consumed",
        environment: "test",
        capability: "saved-card-off-session",
        evidence_id: "[redacted]",
        subject_digest: "[redacted]",
        reviewed_application_revision: REVISION,
        purpose: PURPOSE,
        consumed_at: NOW,
        atomic_consume_verified: true,
        completed_reference: null,
      },
    });
    expect(context.repository.transactionCalls).toBe(1);
    expect(context.repository.events).toEqual([
      `lock:${EVIDENCE_ID}`,
      "cas",
      "receipt",
      "audit",
    ]);
    expect(JSON.stringify(result)).not.toContain(EVIDENCE_ID);
    expect(JSON.stringify(result)).not.toContain(
      context.artifact.subject_digest as string,
    );
    expect(JSON.stringify(result)).not.toContain(NONCE);
    expect(JSON.stringify(result)).not.toContain("stripe:acceptance:");
  });

  it.each([
    ["accepted artifact", () => acceptedArtifact({ ending_balance_micro_usd: 12_000_000 })],
    [
      "signed envelope",
      () => {
        const artifact = acceptedArtifact();
        const envelope = signedEnvelope(artifact);
        envelope.signature = `${envelope.signature}x`;
        return { artifact, envelope };
      },
    ],
    [
      "registry",
      () => ({
        registry: {
          [KEY_ID]: { ...registry()[KEY_ID], status: "revoked" },
        },
      }),
    ],
    ["status", () => ({ status: { ...statusSnapshot(acceptedArtifact()), status: "revoked" } })],
  ])("does not open a transaction when %s verification fails", async (_label, makeOverride) => {
    const override = makeOverride();
    const context =
      "schema" in override
        ? setup({ artifact: override })
        : setup(override as Parameters<typeof setup>[0]);

    const result = await context.run();

    expect(result).toEqual({
      ok: false,
      code: "stripe_test_evidence_verification_failed",
      receipt: null,
    });
    expect(context.repository.transactionCalls).toBe(0);
    expect(context.repository.events).toEqual([]);
    expect(context.repository.receipts).toEqual([]);
    expect(context.repository.audits).toEqual([]);
  });

  it.each([
    ["version", { expected_version: 8 }],
    [
      "nonce",
      { expected_nonce: "stripe:test:consume-nonce:v1:cdefghijklmnopqrstuvwxy" },
    ],
    ["purpose", { purpose: "publish_completed_reference" }],
  ])("fails closed when caller %s does not match the verified status", async (_label, consume) => {
    const context = setup({ consume });

    const result = await context.run();

    expect(result).toEqual({
      ok: false,
      code: "stripe_test_evidence_not_consumable",
      receipt: null,
    });
    expect(context.repository.current.status).toBe("active");
    expect(context.repository.receipts).toEqual([]);
    expect(context.repository.audits).toEqual([]);
  });

  it("derives identity, digest and revision from verified evidence rather than caller overrides", async () => {
    const artifact = acceptedArtifact();
    const context = setup({
      artifact,
      consume: {
        evidence_id: "stripe:test:evidence:v1:defghijklmnopqrstuvwxyza",
        subject_digest: `sha256:${"a".repeat(64)}`,
        reviewed_application_revision:
          "abcdef0123456789abcdef0123456789abcdef01",
        environment: "live",
        capability: "native-checkout",
      },
    });

    const result = await context.run();

    expect(result.ok).toBe(true);
    expect(context.repository.events[0]).toBe(`lock:${EVIDENCE_ID}`);
    expect(context.repository.current).toMatchObject({
      evidence_id: EVIDENCE_ID,
      subject_digest: artifact.subject_digest,
      reviewed_application_revision: REVISION,
      environment: "test",
      capability: "saved-card-off-session",
      status: "consumed",
    });
  });

  it.each([
    ["repository digest", { subject_digest: `sha256:${"b".repeat(64)}` }],
    [
      "repository revision",
      { reviewed_application_revision: "abcdef0123456789abcdef0123456789abcdef01" },
    ],
    ["repository expiry", { expires_at: NOW }],
    ["repository state", { status: "consumed" as const, consumed_at: NOW }],
  ])("fails closed when the %s changed after verification", async (_label, rowOverride) => {
    const artifact = acceptedArtifact();
    const context = setup({ row: evidenceRow(artifact, rowOverride) });

    const result = await context.run();

    expect(result).toEqual({
      ok: false,
      code: "stripe_test_evidence_not_consumable",
      receipt: null,
    });
    expect(context.repository.receipts).toEqual([]);
    expect(context.repository.audits).toEqual([]);
  });

  it("allows at most one concurrent verification-and-consumption request to succeed", async () => {
    const context = setup();

    const results = await Promise.all([
      context.run(),
      context.run(),
      context.run(),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toHaveLength(2);
    expect(context.repository.current.status).toBe("consumed");
    expect(context.repository.receipts).toHaveLength(1);
    expect(context.repository.audits).toHaveLength(1);
  });

  it.each(["receipt", "audit"] as const)(
    "rolls back the consume when the %s write fails",
    async (failure) => {
      const context = setup();
      if (failure === "receipt") context.repository.failReceipt = true;
      if (failure === "audit") context.repository.failAudit = true;

      await expect(context.run()).rejects.toThrow(`${failure} unavailable`);

      expect(context.repository.current).toEqual(evidenceRow(context.artifact));
      expect(context.repository.receipts).toEqual([]);
      expect(context.repository.audits).toEqual([]);
    },
  );
});
