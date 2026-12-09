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

const releaseInput = {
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

function preparedRelease() {
  return buildTypeScriptSdkReleasePlan(releaseInput);
}

function build(
  source: unknown = sourceManifest,
  release: unknown = preparedRelease(),
) {
  return buildTypeScriptSdkStagingManifest(source, release);
}

describe("buildTypeScriptSdkStagingManifest", () => {
  it("builds the exact publish package manifest from reviewed source invariants and release metadata", () => {
    expect(build()).toEqual({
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
    });
  });

  it("does not copy executable, dependency, binary, or registry override surfaces", () => {
    const output = build();

    expect(Reflect.ownKeys(output)).toEqual([
      "name",
      "version",
      "private",
      "type",
      "main",
      "types",
      "exports",
      "files",
      "sideEffects",
      "description",
      "license",
      "repository",
      "keywords",
    ]);
    expect(output).not.toHaveProperty("scripts");
    expect(output).not.toHaveProperty("dependencies");
    expect(output).not.toHaveProperty("devDependencies");
    expect(output).not.toHaveProperty("peerDependencies");
    expect(output).not.toHaveProperty("optionalDependencies");
    expect(output).not.toHaveProperty("bundledDependencies");
    expect(output).not.toHaveProperty("bin");
    expect(output).not.toHaveProperty("publishConfig");
  });

  it.each([
    ["name", "@wheelrouter/sdk-copy"],
    ["version", "0.0.1"],
    ["private", false],
    ["type", "commonjs"],
    ["main", "./dist/other.js"],
    ["types", "./dist/other.d.ts"],
    ["sideEffects", true],
  ])("rejects a changed source invariant %s", (field, value) => {
    expect(() => build({ ...sourceManifest, [field]: value })).toThrow();
  });

  it("requires exact source exports, files, and the build-only source script", () => {
    expect(() =>
      build({
        ...sourceManifest,
        exports: {
          ".": {
            types: "./dist/index.d.ts",
            import: "./dist/index.js",
            require: "./dist/index.cjs",
          },
        },
      }),
    ).toThrow();
    expect(() => build({ ...sourceManifest, files: ["dist", "README.md", "src"] })).toThrow();
    expect(() => build({ ...sourceManifest, scripts: {} })).toThrow();
    expect(() =>
      build({
        ...sourceManifest,
        scripts: {
          ...sourceManifest.scripts,
          prepack: "node steal-secrets.js",
        },
      }),
    ).toThrow();
  });

  it.each([
    ["dependencies", { malicious: "1.0.0" }],
    ["devDependencies", { malicious: "1.0.0" }],
    ["peerDependencies", { malicious: "1.0.0" }],
    ["optionalDependencies", { malicious: "1.0.0" }],
    ["bundledDependencies", ["malicious"]],
    ["bin", { wheelrouter: "./dist/cli.js" }],
    ["publishConfig", { registry: "https://registry.example.invalid/" }],
    ["workspaces", ["packages/*"]],
    ["extra", true],
  ])("rejects an unexpected source package surface %s", (field, value) => {
    expect(() => build({ ...sourceManifest, [field]: value })).toThrow();
  });

  it("requires release package, version, and approved metadata to remain bound", () => {
    const release = preparedRelease();

    expect(() => build(sourceManifest, { ...release, package: "@wheelrouter/sdk-copy" })).toThrow();
    expect(() => build(sourceManifest, { ...release, version: "0.0.0" })).toThrow();
    expect(() =>
      build(sourceManifest, {
        ...release,
        metadata: { ...release.metadata, description: "Changed after review" },
      }),
    ).toThrow();
    expect(() =>
      build(sourceManifest, {
        ...release,
        metadata: { ...release.metadata, keywords: [...release.metadata.keywords, "unreviewed"] },
      }),
    ).toThrow();
  });

  it.each([
    { stage: "published" },
    { publication_authorized: true },
    { completed_reference: "sdk:published:v1:example" },
  ])("rejects a release artifact that is not prepared-only: %o", override => {
    expect(() => build(sourceManifest, { ...preparedRelease(), ...override })).toThrow();
  });

  it("rejects extra release fields instead of treating them as authorization", () => {
    expect(() =>
      build(sourceManifest, {
        ...preparedRelease(),
        registry_token: "must-not-be-read",
      }),
    ).toThrow();
  });

  it("rejects source and release accessors without evaluating them", () => {
    let sourceReads = 0;
    const sourceAccessor = { ...sourceManifest } as Record<string, unknown>;
    Object.defineProperty(sourceAccessor, "name", {
      enumerable: true,
      get() {
        sourceReads += 1;
        return sourceManifest.name;
      },
    });

    let releaseReads = 0;
    const releaseAccessor = { ...preparedRelease() } as Record<string, unknown>;
    Object.defineProperty(releaseAccessor, "stage", {
      enumerable: true,
      get() {
        releaseReads += 1;
        return "prepared_not_published";
      },
    });

    expect(() => build(sourceAccessor)).toThrow();
    expect(() => build(sourceManifest, releaseAccessor)).toThrow();
    expect(sourceReads).toBe(0);
    expect(releaseReads).toBe(0);
  });

  it("rejects source and release proxies", () => {
    expect(() => build(new Proxy({ ...sourceManifest }, {}))).toThrow();
    expect(() => build(sourceManifest, new Proxy({ ...preparedRelease() }, {}))).toThrow();
  });
});
