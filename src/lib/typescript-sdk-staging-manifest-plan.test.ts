import { describe, expect, it } from "vitest";

import { buildTypeScriptSdkReleasePlan } from "./typescript-sdk-release-plan";
import { buildTypeScriptSdkStagingManifest } from "./typescript-sdk-staging-manifest";

const sourceManifest = {
  name: "@wheelrouter/sdk",
  version: "0.0.0",
  private: true,
  type: "module",
  main: "./dist/index.js",
  types: "./dist/index.d.ts",
  exports: {
    ".": {
      types: "./dist/index.d.ts",
      import: "./dist/index.js",
    },
  },
  files: ["dist", "README.md"],
  sideEffects: false,
  scripts: {
    build: "tsc -p tsconfig.build.json",
  },
} as const;

const prePackPlanFields = {
  package: "@wheelrouter/sdk",
  version: "1.0.0",
  reviewed_application_revision: "a".repeat(40),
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
  release_owner: "sdk-release-operator",
  rollback_owner: "sdk-rollback-operator",
  approval_window: {
    starts_at: "2026-09-27T00:00:00Z",
    ends_at: "2026-09-27T01:00:00Z",
  },
  approved_at: "2026-09-27T00:30:00Z",
} as const;

function prePackPlan(
  fields: Record<string, unknown> = prePackPlanFields,
): Record<string, unknown> {
  return buildTypeScriptSdkReleasePlan(fields) as unknown as Record<string, unknown>;
}

const expectedPublishManifest = {
  name: "@wheelrouter/sdk",
  version: "1.0.0",
  private: false,
  type: "module",
  main: "./dist/index.js",
  types: "./dist/index.d.ts",
  exports: {
    ".": {
      types: "./dist/index.d.ts",
      import: "./dist/index.js",
    },
  },
  files: ["dist", "README.md"],
  sideEffects: false,
  description: "TypeScript SDK for the Wheelrouter AI Gateway",
  license: "MIT",
  repository: "https://github.com/wheelrouter/wheelrouter",
  keywords: ["ai-gateway", "openai", "typescript", "wheelrouter"],
} as const;

describe("buildTypeScriptSdkStagingManifest pre-pack release plan", () => {
  it("accepts a validated pre-pack plan and emits exact script-free publish metadata", () => {
    const output = buildTypeScriptSdkStagingManifest(sourceManifest, prePackPlan());

    expect(output).toEqual(expectedPublishManifest);
    expect(Reflect.ownKeys(output)).toEqual(Reflect.ownKeys(expectedPublishManifest));
    expect(output).not.toHaveProperty("plan_digest");
    expect(output).not.toHaveProperty("scripts");
    expect(output).not.toHaveProperty("dependencies");
    expect(output).not.toHaveProperty("bin");
    expect(output).not.toHaveProperty("publishConfig");
  });

  it.each([
    ["version", "1.0.1"],
    ["reviewed_application_revision", "b".repeat(40)],
    ["dist_tag", "next"],
    ["metadata", { ...prePackPlanFields.metadata, description: "Tampered release description" }],
  ])("rejects %s tampering after plan digest review", (field, value) => {
    const reviewed = prePackPlan();

    expect(() =>
      buildTypeScriptSdkStagingManifest(sourceManifest, {
        ...reviewed,
        [field]: value,
      }),
    ).toThrow();
  });

  it("rejects an invalid plan digest", () => {
    expect(() =>
      buildTypeScriptSdkStagingManifest(sourceManifest, {
        ...prePackPlan(),
        plan_digest: "f".repeat(64),
      }),
    ).toThrow();
  });

  it("rejects extra plan fields, including a post-pack tarball digest", () => {
    expect(() =>
      buildTypeScriptSdkStagingManifest(sourceManifest, {
        ...prePackPlan(),
        tarball_sha256: "b".repeat(64),
      }),
    ).toThrow();
    expect(() =>
      buildTypeScriptSdkStagingManifest(sourceManifest, {
        ...prePackPlan(),
        registry_token: "must-not-be-read",
      }),
    ).toThrow();
  });

  it.each(["prepared_not_published", "pre_pack_reviewed", "published"])(
    "rejects non-prepack stage %s even when its digest is recomputed",
    stage => {
      const changed = { ...prePackPlan(), stage };

      expect(() =>
        buildTypeScriptSdkStagingManifest(sourceManifest, changed),
      ).toThrow();
    },
  );
});
