import { describe, expect, it } from "vitest";

import { consumeStripeTestEvidence } from "./stripe-test-evidence-consumption";

const NOW = "2026-09-26T11:00:00Z";
const EVIDENCE_ID = "stripe:test:evidence:v1:abcdefghijklmnopqrstuvwx";
const SUBJECT_DIGEST =
  "sha256:123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0";
const REVISION = "0123456789abcdef0123456789abcdef01234567";
const NONCE = "stripe:test:consume-nonce:v1:bcdefghijklmnopqrstuvwxy";
const PURPOSE = "enable_test_saved_card_off_session";

type EvidenceStatus = "active" | "consumed" | "revoked" | "superseded";

type EvidenceRow = {
  evidence_id: string;
  subject_digest: string;
  reviewed_application_revision: string;
  environment: "test" | "live";
  capability: "saved-card-off-session" | "native-checkout";
  version: number;
  consume_nonce: string;
  consume_purpose: string;
  status: EvidenceStatus;
  expires_at: string;
  consumed_at: string | null;
};

type Write = Readonly<Record<string, unknown>>;

function row(overrides: Partial<EvidenceRow> = {}): EvidenceRow {
  return {
    evidence_id: EVIDENCE_ID,
    subject_digest: SUBJECT_DIGEST,
    reviewed_application_revision: REVISION,
    environment: "test",
    capability: "saved-card-off-session",
    version: 7,
    consume_nonce: NONCE,
    consume_purpose: PURPOSE,
    status: "active",
    expires_at: "2026-09-26T12:00:00Z",
    consumed_at: null,
    ...overrides,
  };
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    evidence_id: EVIDENCE_ID,
    subject_digest: SUBJECT_DIGEST,
    reviewed_application_revision: REVISION,
    environment: "test",
    capability: "saved-card-off-session",
    expected_version: 7,
    expected_nonce: NONCE,
    purpose: PURPOSE,
    now: NOW,
    ...overrides,
  };
}

class MemoryEvidenceRepository {
  current: EvidenceRow;
  receipts: Write[] = [];
  audits: Write[] = [];
  events: string[] = [];
  failReceipt = false;
  failAudit = false;
  private queue: Promise<void> = Promise.resolve();

  constructor(initial: EvidenceRow = row()) {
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
    const previous = this.queue;
    let release = () => {};
    this.queue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;

    const rowBefore = structuredClone(this.current);
    const receiptsBefore = structuredClone(this.receipts);
    const auditsBefore = structuredClone(this.audits);

    try {
      const result = await callback({
        lockAndRead: async (evidenceId) => {
          this.events.push(`lock:${evidenceId}`);
          return this.current.evidence_id === evidenceId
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
      this.current = rowBefore;
      this.receipts = receiptsBefore;
      this.audits = auditsBefore;
      release();
      throw error;
    }
  };
}

function consume(
  repository: MemoryEvidenceRepository,
  overrides: Record<string, unknown> = {},
) {
  return consumeStripeTestEvidence(input(overrides), { repository });
}

describe("consumeStripeTestEvidence", () => {
  it("atomically consumes one exactly-bound active TEST evidence record", async () => {
    const repository = new MemoryEvidenceRepository();

    const result = await consume(repository);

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
    expect(repository.events).toEqual([
      `lock:${EVIDENCE_ID}`,
      "cas",
      "receipt",
      "audit",
    ]);
    expect(repository.current).toMatchObject({
      status: "consumed",
      consumed_at: NOW,
      version: 8,
    });
    expect(repository.receipts).toHaveLength(1);
    expect(repository.audits).toHaveLength(1);
    expect(JSON.stringify(result)).not.toContain(EVIDENCE_ID);
    expect(JSON.stringify(result)).not.toContain(SUBJECT_DIGEST);
    expect(JSON.stringify(result)).not.toContain(NONCE);
  });

  it.each([
    ["evidence id", { evidence_id: "stripe:test:evidence:v1:cdefghijklmnopqrstuvwxy" }],
    ["subject digest", { subject_digest: `sha256:${"a".repeat(64)}` }],
    ["revision", { reviewed_application_revision: "abcdef0123456789abcdef0123456789abcdef01" }],
    ["environment", { environment: "live" }],
    ["capability", { capability: "native-checkout" }],
    ["version", { expected_version: 8 }],
    ["nonce", { expected_nonce: "stripe:test:consume-nonce:v1:cdefghijklmnopqrstuvwxy" }],
    ["purpose", { purpose: "publish_completed_reference" }],
  ])("fails closed before writes when the %s binding differs", async (_label, override) => {
    const repository = new MemoryEvidenceRepository();

    const result = await consume(repository, override);

    expect(result).toEqual({
      ok: false,
      code: "stripe_test_evidence_not_consumable",
      receipt: null,
    });
    expect(repository.current.status).toBe("active");
    expect(repository.receipts).toEqual([]);
    expect(repository.audits).toEqual([]);
    expect(repository.events).not.toContain("cas");
  });

  it.each(["consumed", "revoked", "superseded"] as const)(
    "rejects evidence already marked %s",
    async (status) => {
      const repository = new MemoryEvidenceRepository(row({ status }));

      const result = await consume(repository);

      expect(result).toEqual({
        ok: false,
        code: "stripe_test_evidence_not_consumable",
        receipt: null,
      });
      expect(repository.receipts).toEqual([]);
      expect(repository.audits).toEqual([]);
    },
  );

  it("rejects evidence at its expiry boundary without attempting CAS", async () => {
    const repository = new MemoryEvidenceRepository(
      row({ expires_at: NOW }),
    );

    const result = await consume(repository);

    expect(result.ok).toBe(false);
    expect(repository.events).toEqual([`lock:${EVIDENCE_ID}`]);
    expect(repository.current.status).toBe("active");
  });

  it("allows at most one concurrent consumer to win the versioned CAS", async () => {
    const repository = new MemoryEvidenceRepository();

    const results = await Promise.all([
      consume(repository),
      consume(repository),
      consume(repository),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toHaveLength(2);
    expect(repository.current.status).toBe("consumed");
    expect(repository.receipts).toHaveLength(1);
    expect(repository.audits).toHaveLength(1);
  });

  it.each(["receipt", "audit"] as const)(
    "rolls back consumption when the %s write fails",
    async (failure) => {
      const repository = new MemoryEvidenceRepository();
      if (failure === "receipt") repository.failReceipt = true;
      if (failure === "audit") repository.failAudit = true;

      await expect(consume(repository)).rejects.toThrow(`${failure} unavailable`);

      expect(repository.current).toEqual(row());
      expect(repository.receipts).toEqual([]);
      expect(repository.audits).toEqual([]);
    },
  );

  it("writes only redacted receipt and audit payloads and never issues a completed reference", async () => {
    const repository = new MemoryEvidenceRepository();

    const result = await consume(repository);
    const serializedWrites = JSON.stringify({
      receipts: repository.receipts,
      audits: repository.audits,
    });

    expect(result.receipt?.completed_reference).toBeNull();
    expect(repository.receipts[0]).toMatchObject({
      evidence_id: "[redacted]",
      subject_digest: "[redacted]",
      completed_reference: null,
    });
    expect(repository.audits[0]).toMatchObject({
      action: "stripe_test_evidence.consume",
      evidence_id: "[redacted]",
      subject_digest: "[redacted]",
      purpose: PURPOSE,
    });
    expect(serializedWrites).not.toContain(EVIDENCE_ID);
    expect(serializedWrites).not.toContain(SUBJECT_DIGEST);
    expect(serializedWrites).not.toContain(NONCE);
    expect(serializedWrites).not.toContain("stripe:acceptance:");
  });
});
