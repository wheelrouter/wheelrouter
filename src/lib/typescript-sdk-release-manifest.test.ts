import { describe, expect, it } from "vitest";

import { buildTypeScriptSdkReleaseManifest } from "./typescript-sdk-release-manifest";

const input = {
  package: "@wheelrouter/sdk",
  version: "1.0.0",
  private: false,
  reviewed_application_revision: "a".repeat(40),
  tarball_sha256: "b".repeat(64),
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
  registry_attestations: {
    ownership: {
      status: "attested",
      reviewer_alias: "registry-owner-reviewer",
      reference_alias: "npm-ownership-review-2026-09",
    },
    two_factor_authentication: {
      status: "attested",
      mode: "automation",
      reviewer_alias: "registry-security-reviewer",
      reference_alias: "npm-2fa-review-2026-09",
    },
    provenance: {
      status: "attested",
      provider: "npm",
      reviewer_alias: "provenance-reviewer",
      reference_alias: "npm-provenance-review-2026-09",
    },
  },
  release_owner: "sdk-release-operator",
  rollback_owner: "sdk-rollback-operator",
  approval_window: {
    starts_at: "2026-09-27T00:00:00Z",
    ends_at: "2026-09-27T01:00:00Z",
  },
  prepared_at: "2026-09-27T00:30:00Z",
} as const;

function build(overrides: Record<string, unknown> = {}) {
  return buildTypeScriptSdkReleaseManifest({ ...input, ...overrides });
}

describe("buildTypeScriptSdkReleaseManifest", () => {
  it("builds an exact prepared-only manifest without claiming publication approval", () => {
    expect(build()).toEqual({
      ...input,
      manifest_digest: expect.stringMatching(/^[0-9a-f]{64}$/),
      stage: "prepared_not_published",
      registry_verified: false,
      ownership_verified: false,
      two_factor_verified: false,
      provenance_verified: false,
      publication_authorized: false,
      completed_reference: null,
    });
  });

  it("rejects extra top-level and nested fields", () => {
    expect(() => build({ extra: true })).toThrow();
    expect(() =>
      build({ metadata: { ...input.metadata, homepage: "https://wheelrouter.dev" } }),
    ).toThrow();
    expect(() =>
      build({
        registry_attestations: {
          ...input.registry_attestations,
          token: "must-not-be-accepted",
        },
      }),
    ).toThrow();
  });

  it.each([
    { package: "@wheelrouter/sdk-copy" },
    { package: "@wheeIrouter/sdk" },
    { private: true },
    { version: "0.0.0" },
    { version: "v1.0.0" },
    { version: "1.0" },
    { version: "1.0.0 " },
    { version: "1.0.0-01" },
  ])("rejects an unpublished placeholder or invalid package identity: %o", override => {
    expect(() => build(override)).toThrow();
  });

  it.each([
    { reviewed_application_revision: "a".repeat(39) },
    { reviewed_application_revision: "A".repeat(40) },
    { tarball_sha256: "b".repeat(63) },
    { tarball_sha256: "B".repeat(64) },
    { tarball_sha256: "not-a-digest" },
  ])("rejects weak or non-canonical revision and tarball bindings: %o", override => {
    expect(() => build(override)).toThrow();
  });

  it.each([
    { registry: "https://registry.npmjs.org" },
    { registry: "http://registry.npmjs.org/" },
    { registry: "https://registry.npmjs.org.evil.example/" },
    { registry: "https://npmjs.org/" },
    { registry: " https://registry.npmjs.org/" },
    { dist_tag: "1.0.0" },
    { dist_tag: ".latest" },
    { dist_tag: "release candidate" },
    { dist_tag: "next/tag" },
  ])("rejects a lookalike registry or unsafe dist-tag: %o", override => {
    expect(() => build(override)).toThrow();
  });

  it.each([
    { description: "" },
    { description: "TODO" },
    { license: "UNLICENSED" },
    { license: "SEE LICENSE IN LICENSE" },
    { repository: "http://github.com/wheelrouter/wheelrouter" },
    { repository: "https://github.com/wheelrouter/wheelrouter.git?token=secret" },
    { repository: "https://github.com.evil.example/wheelrouter/wheelrouter" },
    { keywords: [] },
    { keywords: ["ai-gateway", "AI-Gateway"] },
    { keywords: ["ai-gateway", "ai-gateway"] },
    { keywords: ["ai gateway"] },
  ])("rejects placeholder or non-canonical approved metadata: %o", metadataOverride => {
    expect(() =>
      build({ metadata: { ...input.metadata, ...metadataOverride } }),
    ).toThrow();
  });

  it.each([
    { metadata_approval: undefined },
    { metadata_approval: { ...input.metadata_approval, status: "pending" } },
    {
      registry_attestations: {
        ...input.registry_attestations,
        ownership: { ...input.registry_attestations.ownership, status: "pending" },
      },
    },
    {
      registry_attestations: {
        ...input.registry_attestations,
        two_factor_authentication: {
          ...input.registry_attestations.two_factor_authentication,
          mode: "disabled",
        },
      },
    },
    {
      registry_attestations: {
        ...input.registry_attestations,
        provenance: { ...input.registry_attestations.provenance, provider: "custom" },
      },
    },
    { release_owner: "" },
    { rollback_owner: "sdk-release-operator" },
  ])("requires explicit independent approvals and accountable owners: %o", override => {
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
    { prepared_at: "2026-09-26T23:59:59Z" },
    { prepared_at: "2026-09-27T00:30:00.000Z" },
  ])("rejects invalid, non-UTC, or out-of-window approval times: %o", override => {
    expect(() => build(override)).toThrow();
  });

  it("does not infer approvals from package or repository metadata", () => {
    const repoDataOnly = {
      package: input.package,
      version: input.version,
      private: input.private,
      reviewed_application_revision: input.reviewed_application_revision,
      tarball_sha256: input.tarball_sha256,
      registry: input.registry,
      dist_tag: input.dist_tag,
      metadata: input.metadata,
      release_owner: input.release_owner,
      rollback_owner: input.rollback_owner,
      approval_window: input.approval_window,
      prepared_at: input.prepared_at,
    };

    expect(() => buildTypeScriptSdkReleaseManifest(repoDataOnly)).toThrow();
  });

  it("treats supplied registry attestations only as unverified planning claims", () => {
    const result = build();

    expect(result.registry_verified).toBe(false);
    expect(result.ownership_verified).toBe(false);
    expect(result.two_factor_verified).toBe(false);
    expect(result.provenance_verified).toBe(false);
    expect(result.publication_authorized).toBe(false);
    expect(result.completed_reference).toBeNull();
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

    expect(() => buildTypeScriptSdkReleaseManifest(accessor)).toThrow();
    expect(reads).toBe(0);
    expect(() => buildTypeScriptSdkReleaseManifest(new Proxy({ ...input }, {}))).toThrow();
  });
});
