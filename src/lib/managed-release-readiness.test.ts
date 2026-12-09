import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { buildManagedReleaseReadiness } from "./managed-release-readiness";
import {
  MANAGED_ACCEPTANCE_OBJECTS,
  MANAGED_ACCEPTANCE_REQUIRED_ASSERTIONS,
  parseManagedAcceptanceArtifact,
} from "./managed-acceptance-artifact";
import { MANAGED_COMMERCIAL_POLICY_VERSION } from "./managed-commercial-policy";

const now = new Date("2026-09-22T12:00:00.000Z");

function readyEnvironment() {
  const snapshot = JSON.stringify({
    schema: "wheelrouter.managed-native-policy.v1",
    instance_id: "managed-live",
    environment: "live",
    group_id: 7,
    observed_at: "2026-09-22T11:00:00.000Z",
    expires_at: "2026-09-23T11:00:00.000Z",
    models: [
      {
        upstream_model: "gpt-5.6-sol",
        input_per_million_usd: 1,
        output_per_million_usd: 2,
        context_window: 128_000,
        max_request_tokens: 8_192,
        max_request_cost_micro_usd: 1_000_000,
      },
    ],
  });
  const imageModels = JSON.stringify([
    {
      id: "openai/gpt-image-2",
      upstream_model: "gpt-image-2",
      name: "GPT Image 2",
      max_cost_micro_usd: 1_000_000,
      max_images: 4,
      allowed_sizes: ["1024x1024"],
      allowed_qualities: ["high"],
    },
  ]);
  const environment: Record<string, string> = {
    BILLING_ENVIRONMENT: "live",
    SUB2API_MANAGED_ENABLED: "true",
    SUB2API_MANAGED_ENVIRONMENT: "live",
    SUB2API_MANAGED_INSTANCE_ID: "managed-live",
    SUB2API_MANAGED_API_BASE_URL: "https://native.example.invalid/api/v1",
    SUB2API_MANAGED_ADMIN_KEY: "admin-secret-that-must-not-be-printed",
    SUB2API_MANAGED_SECRET: "encryption-secret-that-must-not-be-printed",
    SUB2API_MANAGED_GROUP_ID: "7",
    SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD: "1000000",
    SUB2API_MANAGED_NATIVE_POLICY_EVIDENCE_ENABLED: "true",
    SUB2API_MANAGED_NATIVE_POLICY_EVIDENCE_REF: "acceptance/policy-2026-09-22",
    SUB2API_MANAGED_NATIVE_POLICY_SNAPSHOT_JSON: snapshot,
    SUB2API_MANAGED_NATIVE_POLICY_SNAPSHOT_SHA256: createHash("sha256")
      .update(snapshot)
      .digest("hex"),
    MANAGED_NATIVE_CHECKOUT_ENABLED: "true",
    MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF:
      "stripe:acceptance:live:native-checkout:v1:bcdefghijklmnopqrstuvwxyza",
    MANAGED_SAVED_CARD_ACCEPTANCE_REF:
      "stripe:acceptance:live:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz",
    MANAGED_COMMERCIAL_POLICY_ENABLED: "true",
    MANAGED_COMMERCIAL_POLICY_JSON: JSON.stringify({
      version: MANAGED_COMMERCIAL_POLICY_VERSION,
      billingEnvironment: "live",
      managed: { environment: "live", instanceId: "managed-live" },
      tier: "pay_as_you_go",
      pricing: { kind: "markup", basisPoints: 500 },
      credits: {
        currency: "USD",
        ledgerUnit: "micro-usd",
        microUsdPerUsd: 1_000_000,
        cashIncrementMicroUsd: 10_000,
        redemption: "original-payment-method-only",
      },
      paymentMethods: ["card", "link"],
      tax: {
        handling: "stripe-tax",
        declarationRef: "policy/tax/live-2026-09-22",
      },
    }),
    OFF_SESSION_AUTO_TOP_UP_ENABLED: "true",
    OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED: "true",
    OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT: "live",
    OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF:
      "stripe:acceptance:live:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz",
    MANAGED_RECOVERY_ENABLED: "true",
    MANAGED_RECOVERY_SECRET: "recovery-secret-that-must-not-be-printed",
    MANAGED_RECOVERY_BATCH_LIMIT: "25",
    MANAGED_SANDBOX_ACCEPTANCE_REF: "acceptance/sandbox-2026-09-22",
    MANAGED_AUTHENTICATED_ACCEPTANCE_REF:
      "acceptance/authenticated-2026-09-22",
    MANAGED_IMAGE_ACCEPTANCE_REF: "acceptance/image-2026-09-22",
    SUB2API_MANAGED_IMAGE_MODELS_JSON: imageModels,
  };
  const acceptanceArtifacts = Object.fromEntries(
    (["sandbox", "authenticated", "image"] as const).map((type) => {
      const raw = JSON.stringify({
        assertions: MANAGED_ACCEPTANCE_REQUIRED_ASSERTIONS[type].map((name) => ({
          name,
          passed: true,
        })),
        completed_at:
          type === "sandbox"
            ? "2026-09-22T10:00:00.000Z"
            : type === "authenticated"
              ? "2026-09-22T10:15:00.000Z"
              : "2026-09-22T10:30:00.000Z",
        environment: "test",
        isolation: "isolated",
        object: MANAGED_ACCEPTANCE_OBJECTS[type],
        safety: {
          provider_egress: false,
          real_payment: false,
          secrets_logged: false,
        },
        status: "passed",
      });
      return [type, { parsed: parseManagedAcceptanceArtifact(raw, now), raw }];
    }),
  ) as Record<
    "sandbox" | "authenticated" | "image",
    { parsed: ReturnType<typeof parseManagedAcceptanceArtifact>; raw: string }
  >;
  environment.MANAGED_SANDBOX_ACCEPTANCE_ARTIFACT_JSON =
    acceptanceArtifacts.sandbox.raw;
  environment.MANAGED_AUTHENTICATED_ACCEPTANCE_ARTIFACT_JSON =
    acceptanceArtifacts.authenticated.raw;
  environment.MANAGED_IMAGE_ACCEPTANCE_ARTIFACT_JSON =
    acceptanceArtifacts.image.raw;
  const sandboxSubject = JSON.stringify({
    schema: "wheelrouter.managed-sandbox-subject.v1",
    instance_id: "managed-live",
    environment: "live",
    origin: "https://native.example.invalid",
    group_id: 7,
  });
  const authenticatedSubject = JSON.stringify({
    schema: "wheelrouter.managed-authenticated-subject.v1",
    instance_id: "managed-live",
    environment: "live",
    origin: "https://native.example.invalid",
    group_id: 7,
  });
  const manifest = JSON.stringify({
    schema: "wheelrouter.managed-acceptance-evidence.v1",
    instance_id: "managed-live",
    environment: "live",
    observed_at: "2026-09-22T11:30:00.000Z",
    expires_at: "2026-09-23T11:30:00.000Z",
    evidence: [
      {
        type: "authenticated",
        reference: environment.MANAGED_AUTHENTICATED_ACCEPTANCE_REF,
        status: "passed",
        completed_at: "2026-09-22T10:15:00.000Z",
        content_sha256: acceptanceArtifacts.authenticated.parsed.contentSha256,
        subject_sha256: createHash("sha256")
          .update(authenticatedSubject)
          .digest("hex"),
      },
      {
        type: "sandbox",
        reference: environment.MANAGED_SANDBOX_ACCEPTANCE_REF,
        status: "passed",
        completed_at: "2026-09-22T10:00:00.000Z",
        content_sha256: acceptanceArtifacts.sandbox.parsed.contentSha256,
        subject_sha256: createHash("sha256")
          .update(sandboxSubject)
          .digest("hex"),
      },
      {
        type: "image",
        reference: environment.MANAGED_IMAGE_ACCEPTANCE_REF,
        status: "passed",
        completed_at: "2026-09-22T10:30:00.000Z",
        content_sha256: acceptanceArtifacts.image.parsed.contentSha256,
        subject_sha256: createHash("sha256").update(imageModels).digest("hex"),
      },
    ],
  });
  environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON = manifest;
  environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_SHA256 = createHash("sha256")
    .update(manifest)
    .digest("hex");
  return environment;
}

function repinImageSubject(environment: Record<string, string>) {
  const manifest = JSON.parse(
    environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON,
  );
  const image = manifest.evidence.find(
    (item: { type: string }) => item.type === "image",
  );
  image.subject_sha256 = createHash("sha256")
    .update(environment.SUB2API_MANAGED_IMAGE_MODELS_JSON.trim())
    .digest("hex");
  environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON =
    JSON.stringify(manifest);
  environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_SHA256 = createHash("sha256")
    .update(environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON)
    .digest("hex");
}

describe("managed release readiness", () => {
  it("requires every gate before reporting the managed release ready", () => {
    const report = buildManagedReleaseReadiness(readyEnvironment(), now);
    expect(report.ready).toBe(true);
    expect(report.gates).toHaveLength(9);
    expect(report.gates.every((gate) => gate.ready)).toBe(true);
    expect(report.blockers).toEqual([]);
  });

  it("reports all default-off capabilities as explicit blockers", () => {
    const report = buildManagedReleaseReadiness({}, now);
    expect(report.ready).toBe(false);
    expect(report.blockers).toEqual(
      expect.arrayContaining([
        "managed_core:managed_core_disabled",
        "native_policy_evidence:managed_core_dependency_not_ready",
        "native_checkout:managed_native_checkout_disabled",
        "commercial_policy:managed_core_dependency_not_ready",
        "off_session_auto_top_up:off_session_auto_top_up_disabled",
        "recovery_scheduler:managed_recovery_disabled",
        "sandbox_acceptance:managed_core_dependency_not_ready",
        "authenticated_acceptance:managed_core_dependency_not_ready",
        "image_acceptance:managed_core_dependency_not_ready",
      ]),
    );
  });

  it("does not confuse one enabled gate with aggregate readiness", () => {
    const environment = readyEnvironment();
    environment.MANAGED_IMAGE_ACCEPTANCE_REF = "";
    const report = buildManagedReleaseReadiness(environment, now);
    expect(report.gates.filter((gate) => gate.ready)).toHaveLength(6);
    expect(report.ready).toBe(false);
    expect(report.blockers).toEqual([
      "sandbox_acceptance:managed_acceptance_evidence_mismatch",
      "authenticated_acceptance:managed_acceptance_evidence_mismatch",
      "image_acceptance:managed_acceptance_evidence_mismatch",
    ]);
  });

  it("does not accept image evidence without an explicit priced allowlist", () => {
    const environment = readyEnvironment();
    environment.SUB2API_MANAGED_IMAGE_MODELS_JSON = "[]";
    repinImageSubject(environment);
    const report = buildManagedReleaseReadiness(environment, now);
    expect(report.ready).toBe(false);
    expect(report.blockers).toContain(
      "image_acceptance:managed_image_models_not_configured",
    );
  });

  it("does not accept arbitrary references without a pinned manifest", () => {
    const environment = readyEnvironment();
    environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON = "";
    environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_SHA256 = "";
    const report = buildManagedReleaseReadiness(environment, now);
    expect(report.ready).toBe(false);
    expect(report.blockers).toEqual(
      expect.arrayContaining([
        "sandbox_acceptance:managed_acceptance_evidence_missing",
        "authenticated_acceptance:managed_acceptance_evidence_missing",
        "image_acceptance:managed_acceptance_evidence_missing",
      ]),
    );
  });

  it("does not mark acceptance ready without recomputable artifact content", () => {
    const environment = readyEnvironment();
    delete environment.MANAGED_SANDBOX_ACCEPTANCE_ARTIFACT_JSON;
    const report = buildManagedReleaseReadiness(environment, now);

    expect(report.ready).toBe(false);
    expect(report.blockers).toEqual(
      expect.arrayContaining([
        "sandbox_acceptance:managed_acceptance_evidence_content_unverified",
        "authenticated_acceptance:managed_acceptance_evidence_content_unverified",
        "image_acceptance:managed_acceptance_evidence_content_unverified",
      ]),
    );
    expect(
      report.gates.some(
        (gate) => gate.evidence?.content_checksum_verified === true,
      ),
    ).toBe(false);
  });

  it("requires authenticated HTTP evidence in addition to sandbox and image", () => {
    const environment = readyEnvironment();
    environment.MANAGED_AUTHENTICATED_ACCEPTANCE_REF = "";
    const report = buildManagedReleaseReadiness(environment, now);
    expect(report.ready).toBe(false);
    expect(report.blockers).toEqual(expect.arrayContaining([
      "sandbox_acceptance:managed_acceptance_evidence_mismatch",
      "authenticated_acceptance:managed_acceptance_evidence_mismatch",
      "image_acceptance:managed_acceptance_evidence_mismatch",
    ]));
  });

  it("fails closed when the byte-exact manifest digest is changed", () => {
    const environment = readyEnvironment();
    environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON += " ";
    const report = buildManagedReleaseReadiness(environment, now);
    expect(report.ready).toBe(false);
    expect(report.blockers).toContain(
      "sandbox_acceptance:managed_acceptance_evidence_digest_invalid",
    );
  });

  it("binds image acceptance to the exact current allowlist bytes", () => {
    const environment = readyEnvironment();
    environment.SUB2API_MANAGED_IMAGE_MODELS_JSON =
      environment.SUB2API_MANAGED_IMAGE_MODELS_JSON.replace(
        "GPT Image 2",
        "GPT Image Two",
      );
    const report = buildManagedReleaseReadiness(environment, now);
    expect(report.ready).toBe(false);
    expect(report.blockers).toContain(
      "image_acceptance:managed_acceptance_evidence_mismatch",
    );
  });

  it("never serializes configuration secrets or the policy snapshot", () => {
    const environment = readyEnvironment();
    const serialized = JSON.stringify(
      buildManagedReleaseReadiness(environment, now),
    );
    expect(serialized).not.toContain(environment.SUB2API_MANAGED_ADMIN_KEY);
    expect(serialized).not.toContain(environment.SUB2API_MANAGED_SECRET);
    expect(serialized).not.toContain(environment.MANAGED_RECOVERY_SECRET);
    expect(serialized).not.toContain(
      environment.SUB2API_MANAGED_NATIVE_POLICY_SNAPSHOT_JSON,
    );
    expect(serialized).not.toContain(
      environment.MANAGED_COMMERCIAL_POLICY_JSON,
    );
    expect(serialized).toContain('"exposes_secret_values":false');
  });

  it("requires the commercial policy in addition to native Checkout", () => {
    const environment = readyEnvironment();
    environment.MANAGED_COMMERCIAL_POLICY_ENABLED = "false";
    const report = buildManagedReleaseReadiness(environment, now);
    expect(report.ready).toBe(false);
    expect(report.blockers).toContain(
      "commercial_policy:managed_commercial_policy_disabled",
    );
  });

  it("fails closed when the commercial policy names another managed target", () => {
    const environment = readyEnvironment();
    const commercial = JSON.parse(environment.MANAGED_COMMERCIAL_POLICY_JSON);
    commercial.managed.instanceId = "managed-other";
    environment.MANAGED_COMMERCIAL_POLICY_JSON = JSON.stringify(commercial);
    const report = buildManagedReleaseReadiness(environment, now);
    expect(report.ready).toBe(false);
    expect(report.blockers).toContain(
      "commercial_policy:managed commercial policy must match the billing environment and managed target",
    );
  });

  it("fails closed on malformed enabled configuration without echoing values", () => {
    const environment = readyEnvironment();
    environment.MANAGED_RECOVERY_SECRET = "too-short";
    const report = buildManagedReleaseReadiness(environment, now);
    expect(report.ready).toBe(false);
    expect(report.blockers).toContain(
      "recovery_scheduler:MANAGED_RECOVERY_SECRET must be a non-placeholder secret of at least 32 characters",
    );
    expect(JSON.stringify(report)).not.toContain("too-short");
  });
});
