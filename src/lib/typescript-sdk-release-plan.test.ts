import { describe, expect, it } from "vitest";

import {
  buildTypeScriptSdkReleasePlan,
  validateTypeScriptSdkReleasePlan,
} from "./typescript-sdk-release-plan";

const input = {
  package: "@wheelrouter/sdk",
  version: "1.0.0",
  registry: "https://registry.npmjs.org/",
  dist_tag: "latest",
  metadata: {
    description: "TypeScript SDK for the Wheelrouter AI Gateway",
    license: "MIT",
    repository: "https://github.com/wheelrouter/wheelrouter",
    keywords: ["ai-gateway", "openai", "typescript", "wheelrouter"],
  },
  metadata_approval: {
    status: "approved",
    reviewer_alias: "sdk-release-reviewer",
    reference_alias: "sdk-metadata-approval-2026-09",
  },
  reviewed_application_revision: "a".repeat(40),
  release_owner: "sdk-release-operator",
  rollback_owner: "sdk-rollback-operator",
  approval_window: {
    starts_at: "2026-09-27T00:00:00Z",
    ends_at: "2026-09-27T01:00:00Z",
  },
  approved_at: "2026-09-27T00:30:00Z",
} as const;

function build(overrides: Record<string, unknown> = {}) {
  return buildTypeScriptSdkReleasePlan({ ...input, ...overrides });
}

describe("buildTypeScriptSdkReleasePlan", () => {
  it("builds an exact approved pre-pack plan without artifact or publication claims", () => {
    const result = build();

    expect(result).toEqual({
      ...input,
      plan_digest: expect.stringMatching(/^[0-9a-f]{64}$/),
      stage: "approved_for_offline_pack",
      publication_authorized: false,
      completed_reference: null,
    });
    expect(Reflect.ownKeys(result)).toEqual([
      "package",
      "version",
      "registry",
      "dist_tag",
      "metadata",
      "metadata_approval",
      "reviewed_application_revision",
      "release_owner",
      "rollback_owner",
      "approval_window",
      "approved_at",
      "plan_digest",
      "stage",
      "publication_authorized",
      "completed_reference",
    ]);
    expect(result).not.toHaveProperty("tarball_sha256");
    expect(result).not.toHaveProperty("tarball_digest");
    expect(result).not.toHaveProperty("registry_attestations");
    expect(result).not.toHaveProperty("registry_verified");
    expect(result).not.toHaveProperty("ownership_verified");
    expect(result).not.toHaveProperty("two_factor_verified");
    expect(result).not.toHaveProperty("provenance_verified");
  });

  it("produces a deterministic domain-separated plan digest", () => {
    expect(build().plan_digest).toBe(build().plan_digest);
    expect(build({ version: "1.0.1" }).plan_digest).not.toBe(build().plan_digest);
  });

  it("rejects extra top-level and nested fields", () => {
    expect(() => build({ extra: true })).toThrow();
    expect(() =>
      build({ metadata: { ...input.metadata, homepage: "https://wheelrouter.dev" } }),
    ).toThrow();
    expect(() =>
      build({
        metadata_approval: {
          ...input.metadata_approval,
          registry_token: "must-not-be-accepted",
        },
      }),
    ).toThrow();
    expect(() =>
      build({
        approval_window: {
          ...input.approval_window,
          timezone: "UTC",
        },
      }),
    ).toThrow();
  });

  it.each([
    { package: "@wheelrouter/sdk-copy" },
    { package: "@wheeIrouter/sdk" },
    { version: "0.0.0" },
    { version: "v1.0.0" },
    { version: "1.0" },
    { version: "1.0.0 " },
    { registry: "https://registry.npmjs.org" },
    { registry: "http://registry.npmjs.org/" },
    { registry: "https://registry.npmjs.org.evil.example/" },
    { dist_tag: "1.0.0" },
    { dist_tag: ".latest" },
    { dist_tag: "release candidate" },
  ])("rejects an invalid release identity: %o", override => {
    expect(() => build(override)).toThrow();
  });

  it.each([
    { reviewed_application_revision: "a".repeat(39) },
    { reviewed_application_revision: "A".repeat(40) },
    { reviewed_application_revision: "not-a-revision" },
    { release_owner: "" },
    { rollback_owner: "sdk-release-operator" },
  ])("requires a reviewed revision and independent accountable owners: %o", override => {
    expect(() => build(override)).toThrow();
  });

  it.each([
    { description: "" },
    { description: "TODO" },
    { license: "UNLICENSED" },
    { repository: "http://github.com/wheelrouter/wheelrouter" },
    { repository: "https://github.com/wheelrouter/wheelrouter?token=secret" },
    { keywords: [] },
    { keywords: ["ai-gateway", "ai-gateway"] },
    { keywords: ["ai gateway"] },
  ])("rejects unapproved or non-canonical package metadata: %o", metadataOverride => {
    expect(() =>
      build({ metadata: { ...input.metadata, ...metadataOverride } }),
    ).toThrow();
  });

  it.each([
    { metadata_approval: undefined },
    { metadata_approval: { ...input.metadata_approval, status: "pending" } },
    { metadata_approval: { ...input.metadata_approval, reviewer_alias: "" } },
    { metadata_approval: { ...input.metadata_approval, reference_alias: "" } },
  ])("requires explicit metadata approval: %o", override => {
    expect(() => build(override)).toThrow();
  });

  it.each([
    {
      approval_window: {
        starts_at: "2026-09-27T00:00:00+08:00",
        ends_at: "2026-09-27T01:00:00Z",
      },
    },
    {
      approval_window: {
        starts_at: "2026-09-27T01:00:00Z",
        ends_at: "2026-09-27T00:00:00Z",
      },
    },
    {
      approval_window: {
        starts_at: "2026-09-27T00:00:00Z",
        ends_at: "2026-09-28T00:00:01Z",
      },
    },
    { approved_at: "2026-09-26T23:59:59Z" },
    { approved_at: "2026-09-27T00:30:00.000Z" },
  ])("rejects a non-UTC or invalid approval window: %o", override => {
    expect(() => build(override)).toThrow();
  });

  it("rejects tarball digests and registry attestations at the pre-pack boundary", () => {
    expect(() => build({ tarball_sha256: "b".repeat(64) })).toThrow();
    expect(() => build({ tarball_digest: "b".repeat(64) })).toThrow();
    expect(() => build({ registry_attestations: {} })).toThrow();
    expect(() => build({ ownership_verified: true })).toThrow();
  });

  it("rejects accessors and proxies without evaluating them", () => {
    let reads = 0;
    const accessor = { ...input } as Record<string, unknown>;
    Object.defineProperty(accessor, "package", {
      enumerable: true,
      get() {
        reads += 1;
        return input.package;
      },
    });

    expect(() => buildTypeScriptSdkReleasePlan(accessor)).toThrow();
    expect(reads).toBe(0);
    expect(() => buildTypeScriptSdkReleasePlan(new Proxy({ ...input }, {}))).toThrow();
    expect(() =>
      build({ metadata: new Proxy({ ...input.metadata }, {}) }),
    ).toThrow();
  });
});

describe("validateTypeScriptSdkReleasePlan", () => {
  it("accepts an unchanged plan and returns the canonical safe projection", () => {
    const plan = build();

    expect(validateTypeScriptSdkReleasePlan(plan)).toEqual(plan);
  });

  it("detects metadata and approval tampering through digest revalidation", () => {
    const plan = build();

    expect(() =>
      validateTypeScriptSdkReleasePlan({
        ...plan,
        metadata: { ...plan.metadata, description: "Changed after approval" },
      }),
    ).toThrow();
    expect(() =>
      validateTypeScriptSdkReleasePlan({
        ...plan,
        metadata_approval: {
          ...plan.metadata_approval,
          reference_alias: "different-approval",
        },
      }),
    ).toThrow();
    expect(() =>
      validateTypeScriptSdkReleasePlan({
        ...plan,
        reviewed_application_revision: "b".repeat(40),
      }),
    ).toThrow();
  });

  it("rejects digest substitution, authorization claims, and added artifact fields", () => {
    const plan = build();

    expect(() =>
      validateTypeScriptSdkReleasePlan({ ...plan, plan_digest: "0".repeat(64) }),
    ).toThrow();
    expect(() =>
      validateTypeScriptSdkReleasePlan({ ...plan, publication_authorized: true }),
    ).toThrow();
    expect(() =>
      validateTypeScriptSdkReleasePlan({ ...plan, completed_reference: "sdk:published:v1:x" }),
    ).toThrow();
    expect(() =>
      validateTypeScriptSdkReleasePlan({ ...plan, tarball_sha256: "b".repeat(64) }),
    ).toThrow();
  });

  it("rejects proxy and accessor plans without evaluating them", () => {
    const plan = build();
    let reads = 0;
    const accessor = { ...plan } as Record<string, unknown>;
    Object.defineProperty(accessor, "plan_digest", {
      enumerable: true,
      get() {
        reads += 1;
        return plan.plan_digest;
      },
    });

    expect(() => validateTypeScriptSdkReleasePlan(accessor)).toThrow();
    expect(reads).toBe(0);
    expect(() => validateTypeScriptSdkReleasePlan(new Proxy({ ...plan }, {}))).toThrow();
  });
});
