import { describe, expect, it } from "vitest";

import { buildTypeScriptSdkReleasePlan } from "./typescript-sdk-release-plan";
import { buildTypeScriptSdkReviewedArtifact } from "./typescript-sdk-reviewed-artifact";
import { validateTypeScriptSdkReviewedPublishBinding } from "./typescript-sdk-reviewed-publish-binding";

const revision = "a".repeat(40);
const tarballSha256 = "c".repeat(64);
const archive = {
  entry_count: 24,
  total_size_bytes: 120_000,
  entries_digest: "d".repeat(64),
} as const;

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

const artifact = buildTypeScriptSdkReviewedArtifact(plan, {
  observed_application_revision: revision,
  worktree_clean: true,
  generated_package_json_sha256: "b".repeat(64),
  tarball_sha256: tarballSha256,
  archive,
  pack_tool: { name: "npm", version: "11.6.1" },
  created_at: "2026-09-27T00:30:00Z",
});

function bindingInput(overrides: Record<string, unknown> = {}) {
  return {
    release_plan: plan,
    reviewed_artifact: artifact,
    observed_tarball_sha256: tarballSha256,
    observed_archive: archive,
    ...overrides,
  };
}

describe("TypeScript SDK reviewed publish binding", () => {
  it("returns only a frozen, non-authorizing binding for an exact reviewed pack", () => {
    const binding = validateTypeScriptSdkReviewedPublishBinding(bindingInput());

    expect(binding).toEqual({
      package: "@wheelrouter/sdk",
      version: "1.0.0",
      registry: "https://registry.npmjs.org/",
      dist_tag: "latest",
      reviewed_application_revision: revision,
      plan_digest: plan.plan_digest,
      artifact_digest: artifact.artifact_digest,
      tarball_sha256: tarballSha256,
      archive,
      publication_authorized: false,
    });
    expect(Object.isFrozen(binding)).toBe(true);
    expect(Object.isFrozen(binding.archive)).toBe(true);
    expect(binding).not.toHaveProperty("completed_reference");
    expect(binding).not.toHaveProperty("ownership_verified");
    expect(binding).not.toHaveProperty("two_factor_verified");
    expect(binding).not.toHaveProperty("provenance_verified");
  });

  it.each([
    { observed_tarball_sha256: "e".repeat(64) },
    { observed_tarball_sha256: "C".repeat(64) },
    { observed_archive: { ...archive, entry_count: archive.entry_count + 1 } },
    { observed_archive: { ...archive, total_size_bytes: archive.total_size_bytes + 1 } },
    { observed_archive: { ...archive, entries_digest: "e".repeat(64) } },
  ])("rejects an observed tarball or archive that differs from the review: %o", override => {
    expect(() => validateTypeScriptSdkReviewedPublishBinding(bindingInput(override))).toThrow(
      "typescript_sdk_reviewed_publish_binding_invalid",
    );
  });

  it.each([
    { release_plan: { ...plan, version: "1.0.1" } },
    { release_plan: { ...plan, registry: "https://registry.example.invalid/" } },
    { release_plan: { ...plan, dist_tag: "next" } },
    { release_plan: { ...plan, reviewed_application_revision: "f".repeat(40) } },
    { release_plan: { ...plan, plan_digest: "0".repeat(64) } },
    { reviewed_artifact: { ...artifact, package: "@other/sdk" } },
    { reviewed_artifact: { ...artifact, version: "1.0.1" } },
    { reviewed_artifact: { ...artifact, plan_digest: "0".repeat(64) } },
    { reviewed_artifact: { ...artifact, artifact_digest: "0".repeat(64) } },
    { reviewed_artifact: { ...artifact, publication_authorized: true } },
  ])("rejects a tampered plan or reviewed artifact binding: %o", override => {
    expect(() => validateTypeScriptSdkReviewedPublishBinding(bindingInput(override))).toThrow(
      "typescript_sdk_reviewed_publish_binding_invalid",
    );
  });

  it("rejects extra fields at every new binding boundary", () => {
    expect(() =>
      validateTypeScriptSdkReviewedPublishBinding({ ...bindingInput(), publish_authorized: true }),
    ).toThrow("typescript_sdk_reviewed_publish_binding_invalid");
    expect(() =>
      validateTypeScriptSdkReviewedPublishBinding({
        ...bindingInput(),
        observed_archive: { ...archive, path: "package/package.json" },
      }),
    ).toThrow("typescript_sdk_reviewed_publish_binding_invalid");
  });

  it("rejects proxies and accessors without invoking caller code", () => {
    let reads = 0;
    const accessor = bindingInput();
    Object.defineProperty(accessor, "observed_tarball_sha256", {
      enumerable: true,
      get() {
        reads += 1;
        return tarballSha256;
      },
    });

    expect(() => validateTypeScriptSdkReviewedPublishBinding(accessor)).toThrow(
      "typescript_sdk_reviewed_publish_binding_invalid",
    );
    expect(reads).toBe(0);
    expect(() =>
      validateTypeScriptSdkReviewedPublishBinding(new Proxy(bindingInput(), {})),
    ).toThrow("typescript_sdk_reviewed_publish_binding_invalid");
    expect(() =>
      validateTypeScriptSdkReviewedPublishBinding({
        ...bindingInput(),
        observed_archive: new Proxy({ ...archive }, {}),
      }),
    ).toThrow("typescript_sdk_reviewed_publish_binding_invalid");
  });
});
