import { createHash, generateKeyPairSync, sign } from "node:crypto";

import { describe, expect, it } from "vitest";

import { verifyStripeTestTrustedEvidence } from "./stripe-test-trusted-evidence";

const NOW = "2026-09-26T11:00:00Z";
const SIGNATURE_DOMAIN = "ai-gateway/stripe-test-trusted-evidence/signature/v1";
const KEY_ID = "stripe:test:trust-key:v1:abcdefghijklmnopqrstuvwx";
const ISSUER_REF = "stripe:test:issuer:v1:bcdefghijklmnopqrstuvwxy";
const EVIDENCE_ID = "stripe:test:evidence:v1:cdefghijklmnopqrstuvwxyz";
const REVISION = "0123456789abcdef0123456789abcdef01234567";
const ACCEPTED_SUBJECT_DOMAIN =
  "ai-gateway/stripe-test-accepted-evidence/subject/v1";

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

const SUBJECT_DIGEST = acceptedArtifact().subject_digest as string;

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const unrelatedKeyPair = generateKeyPairSync("ed25519");
const publicKeySpkiDer = publicKey.export({ format: "der", type: "spki" });
const publicKeySpkiBase64Url = publicKeySpkiDer.toString("base64url");

type Envelope = Record<string, unknown>;

function signaturePayload(envelope: Envelope) {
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

function signedEnvelope(overrides: Envelope = {}) {
  const envelope: Envelope = {
    schema: "ai_gateway.stripe_test_trusted_evidence.v1",
    algorithm: "Ed25519",
    issuer_ref: ISSUER_REF,
    key_id: KEY_ID,
    environment: "test",
    capability: "saved-card-off-session",
    evidence_id: EVIDENCE_ID,
    subject_digest: SUBJECT_DIGEST,
    reviewed_application_revision: REVISION,
    issued_at: "2026-09-26T10:30:00Z",
    expires_at: "2026-09-27T10:30:00Z",
    ...overrides,
  };
  envelope.signature = sign(
    null,
    signaturePayload(envelope),
    privateKey,
  ).toString("base64url");
  return envelope;
}

function registry(overrides: Record<string, unknown> = {}) {
  return {
    [KEY_ID]: {
      algorithm: "Ed25519",
      issuer_ref: ISSUER_REF,
      environment: "test",
      capability: "saved-card-off-session",
      status: "active",
      public_key_spki_base64url: publicKeySpkiBase64Url,
      ...overrides,
    },
  };
}

function registryWithRecord(record: unknown) {
  return { [KEY_ID]: record };
}

function statusSnapshot(overrides: Record<string, unknown> = {}) {
  return {
    evidence_id: EVIDENCE_ID,
    subject_digest: SUBJECT_DIGEST,
    reviewed_application_revision: REVISION,
    status: "active",
    consumed: false,
    ...overrides,
  };
}

function verify(
  envelope: unknown = signedEnvelope(),
  options: Record<string, unknown> = {},
) {
  return verifyStripeTestTrustedEvidence(envelope, {
    now: NOW,
    expected_environment: "test",
    expected_capability: "saved-card-off-session",
    expected_revision: REVISION,
    public_key_registry: registry(),
    status_snapshot: statusSnapshot(),
    accepted_artifact: acceptedArtifact(),
    ...options,
  });
}

describe("verifyStripeTestTrustedEvidence", () => {
  it("verifies an active, unconsumed Ed25519 envelope without issuing a completed reference", () => {
    const result = verify();

    expect(result).toEqual({
      valid: true,
      issues: [],
      verification: {
        trusted: true,
        environment: "test",
        capability: "saved-card-off-session",
        evidence_id: "[redacted]",
        subject_digest: SUBJECT_DIGEST,
        reviewed_application_revision: REVISION,
        issuer_ref: "[redacted]",
        key_id: "[redacted]",
        issued_at: "2026-09-26T10:30:00Z",
        expires_at: "2026-09-27T10:30:00Z",
        signature_verified: true,
        status_verified: true,
        atomic_consume_required: true,
        completed_reference: null,
      },
    });

    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.issues)).toBe(true);
    expect(Object.isFrozen(result.verification)).toBe(true);
    expect(JSON.stringify(result)).not.toContain(EVIDENCE_ID);
    expect(JSON.stringify(result)).not.toContain(ISSUER_REF);
    expect(JSON.stringify(result)).not.toContain(KEY_ID);
    for (const value of Object.values(acceptedArtifact()).filter(
      (entry) => typeof entry === "string" && /(?:_ref|:v1:)/.test(entry),
    )) {
      expect(JSON.stringify(result)).not.toContain(value);
    }
  });

  it.each([
    ["an extra field", { unexpected: true }],
    ["a failed off-session result", { off_session_charge_result: "failed" }],
    ["a tampered balance", { ending_balance_micro_usd: 12_000_000 }],
    ["a live discriminator", { environment: "live" }],
    ["a different capability", { capability: "native-checkout" }],
  ])(
    "rejects accepted artifact with %s before trust succeeds",
    (_label, override) => {
      const artifact = acceptedArtifact();
      Object.assign(artifact, override);

      const result = verify(signedEnvelope(), { accepted_artifact: artifact });

      expect(result.valid).toBe(false);
      expect(result.verification).toBeNull();
    },
  );

  it.each([
    [
      "evidence_id",
      { evidence_id: "stripe:test:evidence:v1:defghijklmnopqrstuvwxyza" },
    ],
    [
      "subject_digest",
      {
        top_up_amount_micro_usd: 11_000_000,
        ending_balance_micro_usd: 12_000_000,
      },
    ],
    [
      "reviewed revision",
      {
        reviewed_application_revision:
          "abcdef0123456789abcdef0123456789abcdef01",
        executed_application_revision:
          "abcdef0123456789abcdef0123456789abcdef01",
      },
    ],
  ])(
    "binds the accepted artifact %s to the envelope and status",
    (_label, override) => {
      const result = verify(signedEnvelope(), {
        accepted_artifact: acceptedArtifact(override),
      });

      expect(result.valid).toBe(false);
      expect(result.verification).toBeNull();
    },
  );

  it.each([
    ["extra field", { unexpected: true }],
    ["wrong schema", { schema: "ai_gateway.stripe_test_trusted_evidence.v2" }],
    ["algorithm downgrade", { algorithm: "ES256" }],
    ["live environment", { environment: "live" }],
    ["wrong capability", { capability: "native-checkout" }],
  ])("rejects a closed envelope with %s", (_label, override) => {
    const result = verify(signedEnvelope(override));

    expect(result.valid).toBe(false);
    expect(result.verification).toBeNull();
  });

  it.each([
    ["evidence_id", "stripe:test:evidence:v1:defghijklmnopqrstuvwxyza"],
    [
      "subject_digest",
      "sha256:abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
    ],
    [
      "reviewed_application_revision",
      "abcdef0123456789abcdef0123456789abcdef01",
    ],
    ["issued_at", "2026-09-26T10:29:59Z"],
    ["expires_at", "2026-09-27T10:29:59Z"],
  ])("binds the signature to %s", (field, value) => {
    const envelope = signedEnvelope();
    envelope[field] = value;

    const result = verify(envelope);

    expect(result.valid).toBe(false);
    expect(result.verification).toBeNull();
  });

  it("rejects signature bytes produced by an unrelated Ed25519 key", () => {
    const envelope = signedEnvelope();
    envelope.signature = sign(
      null,
      signaturePayload(envelope),
      unrelatedKeyPair.privateKey,
    ).toString("base64url");

    expect(verify(envelope).valid).toBe(false);
  });

  it("rejects a tampered signature", () => {
    const envelope = signedEnvelope();
    const signature = envelope.signature as string;
    envelope.signature = `${signature.slice(0, -1)}${signature.endsWith("a") ? "b" : "a"}`;

    expect(verify(envelope).valid).toBe(false);
  });

  it("rejects an unknown public key", () => {
    expect(
      verify(signedEnvelope(), { public_key_registry: Object.create(null) })
        .valid,
    ).toBe(false);
  });

  it.each([
    ["padded/noncanonical base64url", `${publicKeySpkiBase64Url}=`],
    [
      "raw 32-byte Ed25519 key",
      publicKeySpkiDer.subarray(-32).toString("base64url"),
    ],
    [
      "wrong-length SPKI",
      publicKeySpkiDer.subarray(0, -1).toString("base64url"),
    ],
    [
      "wrong SPKI prefix",
      Buffer.concat([
        Buffer.from([0x31]),
        publicKeySpkiDer.subarray(1),
      ]).toString("base64url"),
    ],
    [
      "PEM public key",
      publicKey.export({ format: "pem", type: "spki" }).toString(),
    ],
    ["JWK public key", publicKey.export({ format: "jwk" })],
    [
      "private Ed25519 material",
      privateKey.export({ format: "der", type: "pkcs8" }).toString("base64url"),
    ],
    [
      "RSA SPKI DER",
      generateKeyPairSync("rsa", { modulusLength: 2048 })
        .publicKey.export({ format: "der", type: "spki" })
        .toString("base64url"),
    ],
    [
      "P-256 SPKI DER",
      generateKeyPairSync("ec", { namedCurve: "prime256v1" })
        .publicKey.export({ format: "der", type: "spki" })
        .toString("base64url"),
    ],
  ])("rejects %s key material in the registry", (_label, publicKeyMaterial) => {
    expect(
      verify(signedEnvelope(), {
        public_key_registry: registry({
          public_key_spki_base64url: publicKeyMaterial,
        }),
      }).valid,
    ).toBe(false);
  });

  it("fails closed on a registry record with a getter", () => {
    const record = Object.create(null) as Record<string, unknown>;
    Object.defineProperties(record, {
      algorithm: { enumerable: true, value: "Ed25519" },
      issuer_ref: { enumerable: true, value: ISSUER_REF },
      environment: { enumerable: true, value: "test" },
      capability: { enumerable: true, value: "saved-card-off-session" },
      status: { enumerable: true, value: "active" },
      public_key_spki_base64url: {
        enumerable: true,
        get() {
          throw new Error("key material getter must not run");
        },
      },
    });

    expect(
      verify(signedEnvelope(), {
        public_key_registry: registryWithRecord(record),
      }).valid,
    ).toBe(false);
  });

  it("fails closed on a proxied registry record", () => {
    const record = new Proxy(registry()[KEY_ID], {
      get() {
        throw new Error("registry record proxy must not run");
      },
      ownKeys() {
        throw new Error("registry record proxy must not enumerate");
      },
    });

    expect(
      verify(signedEnvelope(), {
        public_key_registry: registryWithRecord(record),
      }).valid,
    ).toBe(false);
  });

  it("rejects a noncanonical base64url signature", () => {
    const envelope = signedEnvelope();
    envelope.signature = `${envelope.signature}=`;

    expect(verify(envelope).valid).toBe(false);
  });

  it("fails closed when registry property lookup throws", () => {
    const throwingRegistry = Object.create(null) as Record<string, unknown>;
    Object.defineProperty(throwingRegistry, KEY_ID, {
      enumerable: true,
      get() {
        throw new Error("registry unavailable");
      },
    });

    expect(
      verify(signedEnvelope(), { public_key_registry: throwingRegistry }).valid,
    ).toBe(false);
  });

  it.each(["revoked", "superseded"])("rejects a %s public key", (status) => {
    expect(
      verify(signedEnvelope(), {
        public_key_registry: registry({ status }),
      }).valid,
    ).toBe(false);
  });

  it.each(["revoked", "superseded", "consumed"])(
    "rejects %s evidence status",
    (status) => {
      expect(
        verify(signedEnvelope(), {
          status_snapshot: statusSnapshot({
            status,
            consumed: status === "consumed",
          }),
        }).valid,
      ).toBe(false);
    },
  );

  it("rejects an active status marked consumed", () => {
    expect(
      verify(signedEnvelope(), {
        status_snapshot: statusSnapshot({ consumed: true }),
      }).valid,
    ).toBe(false);
  });

  it.each([
    ["evidence_id", "stripe:test:evidence:v1:defghijklmnopqrstuvwxyza"],
    [
      "subject_digest",
      "sha256:abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
    ],
    [
      "reviewed_application_revision",
      "abcdef0123456789abcdef0123456789abcdef01",
    ],
  ])("rejects a status snapshot with mismatched %s", (field, value) => {
    expect(
      verify(signedEnvelope(), {
        status_snapshot: statusSnapshot({ [field]: value }),
      }).valid,
    ).toBe(false);
  });

  it("rejects an expired envelope", () => {
    expect(
      verify(signedEnvelope(), { now: "2026-09-27T10:30:00Z" }).valid,
    ).toBe(false);
  });

  it("rejects an envelope issued in the future", () => {
    expect(
      verify(signedEnvelope(), { now: "2026-09-26T10:29:59Z" }).valid,
    ).toBe(false);
  });

  it("rejects registry metadata that does not match the signed envelope", () => {
    expect(
      verify(signedEnvelope(), {
        public_key_registry: registry({ environment: "live" }),
      }).valid,
    ).toBe(false);
    expect(
      verify(signedEnvelope(), {
        public_key_registry: registry({ capability: "native-checkout" }),
      }).valid,
    ).toBe(false);
    expect(
      verify(signedEnvelope(), {
        public_key_registry: registry({
          issuer_ref: "stripe:test:issuer:v1:defghijklmnopqrstuvwxyza",
        }),
      }).valid,
    ).toBe(false);
  });

  it("never treats verification as an atomic consume or completed-reference issuance", () => {
    const first = verify();
    const second = verify();

    expect(first.valid).toBe(true);
    expect(second.valid).toBe(true);
    expect(first.verification?.atomic_consume_required).toBe(true);
    expect(second.verification?.atomic_consume_required).toBe(true);
    expect(first.verification?.completed_reference).toBeNull();
    expect(second.verification?.completed_reference).toBeNull();
  });
});
