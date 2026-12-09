import { describe, expect, it } from "vitest";

import { buildTypeScriptSdkReleasePlan } from "./typescript-sdk-release-plan";
import {
  buildTypeScriptSdkReviewedArtifact,
  validateTypeScriptSdkReviewedArtifact,
} from "./typescript-sdk-reviewed-artifact";

const revision = "a".repeat(40);
const plan = buildTypeScriptSdkReleasePlan({
  package: "@wheelrouter/sdk",
  version: "1.0.0",
  registry: "https://registry.npmjs.org/",
  dist_tag: "latest",
  metadata: {
    description: "TypeScript SDK for the Wheelrouter AI Gateway",
    license: "MIT",
    repository: "https://github.com/wheelrouter/wheelrouter",
    keywords: ["ai-gateway", "openai", "typescript"],
  },
  metadata_approval: {
    status: "approved",
    reviewer_alias: "sdk-release-reviewer",
    reference_alias: "sdk-metadata-approval-2026-09",
  },
  reviewed_application_revision: revision,
  release_owner: "sdk-release-operator",
  rollback_owner: "sdk-rollback-operator",
  approval_window: {
    starts_at: "2026-09-27T00:00:00Z",
    ends_at: "2026-09-27T01:00:00Z",
  },
  approved_at: "2026-09-27T00:10:00Z",
});

const input = {
  observed_application_revision: revision,
  worktree_clean: true,
  generated_package_json_sha256: "b".repeat(64),
  tarball_sha256: "c".repeat(64),
  archive: {
    entry_count: 24,
    total_size_bytes: 120_000,
    entries_digest: "d".repeat(64),
  },
  pack_tool: { name: "npm", version: "11.6.1" },
  created_at: "2026-09-27T00:30:00Z",
} as const;

describe("TypeScript SDK reviewed artifact", () => {
  it("binds a clean observed pack to the reviewed plan without publication claims", () => {
    const artifact = buildTypeScriptSdkReviewedArtifact(plan, input);

    expect(artifact).toMatchObject({
      package: "@wheelrouter/sdk",
      version: "1.0.0",
      plan_digest: plan.plan_digest,
      reviewed_application_revision: revision,
      observed_application_revision: revision,
      stage: "packed_not_published",
      publication_authorized: false,
      completed_reference: null,
      artifact_digest: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(artifact).not.toHaveProperty("ownership_verified");
    expect(artifact).not.toHaveProperty("two_factor_verified");
    expect(artifact).not.toHaveProperty("provenance_verified");
    expect(validateTypeScriptSdkReviewedArtifact(plan, artifact)).toEqual(artifact);
  });

  it.each([
    { observed_application_revision: "e".repeat(40) },
    { worktree_clean: false },
    { generated_package_json_sha256: "B".repeat(64) },
    { tarball_sha256: "placeholder" },
    { created_at: "2026-09-27T01:00:01Z" },
    { pack_tool: { name: "pnpm", version: "10.0.0" } },
    { archive: { ...input.archive, entry_count: 257 } },
    { archive: { ...input.archive, total_size_bytes: 33 * 1024 * 1024 } },
  ])("rejects an unreviewed or unsafe pack observation: %o", override => {
    expect(() => buildTypeScriptSdkReviewedArtifact(plan, { ...input, ...override })).toThrow(
      "typescript_sdk_reviewed_artifact_invalid",
    );
  });

  it("detects any artifact or plan binding tamper", () => {
    const artifact = buildTypeScriptSdkReviewedArtifact(plan, input);
    expect(() => validateTypeScriptSdkReviewedArtifact(plan, { ...artifact, artifact_digest: "0".repeat(64) })).toThrow();
    expect(() => validateTypeScriptSdkReviewedArtifact(plan, { ...artifact, plan_digest: "0".repeat(64) })).toThrow();
    expect(() => validateTypeScriptSdkReviewedArtifact(plan, { ...artifact, publication_authorized: true })).toThrow();
    expect(() => validateTypeScriptSdkReviewedArtifact(plan, { ...artifact, registry_verified: true })).toThrow();
  });

  it("rejects proxies and accessors without reading them", () => {
    let reads = 0;
    const accessor = { ...input } as Record<string, unknown>;
    Object.defineProperty(accessor, "tarball_sha256", {
      enumerable: true,
      get() {
        reads += 1;
        return "c".repeat(64);
      },
    });
    expect(() => buildTypeScriptSdkReviewedArtifact(plan, accessor)).toThrow();
    expect(reads).toBe(0);
    expect(() => buildTypeScriptSdkReviewedArtifact(plan, new Proxy({ ...input }, {}))).toThrow();
  });
});
