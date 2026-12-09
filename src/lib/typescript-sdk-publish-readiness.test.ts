import { describe, expect, it } from "vitest";

import { inspectTypescriptSdkPublishReadiness } from "#/lib/typescript-sdk-publish-readiness";

function createReadyManifest(): Record<string, unknown> {
  return {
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
    description: "TypeScript client for the WheelRouter AI Gateway.",
    license: "MIT",
    repository: {
      type: "git",
      url: "https://github.com/wheelrouter/ai-gateway.git",
    },
    keywords: ["ai-gateway", "typescript"],
  };
}

describe("TypeScript SDK publish readiness", () => {
  it("accepts a complete publishable ESM package manifest", () => {
    expect(inspectTypescriptSdkPublishReadiness(createReadyManifest())).toEqual(
      {
        issues: [],
        ready: true,
      },
    );
  });

  it("reports publication blockers in deterministic policy order", () => {
    const result = inspectTypescriptSdkPublishReadiness({
      name: "wrong-package",
      version: "0.0.0",
      private: true,
      type: "commonjs",
      main: "source.ts",
      types: "source.d.ts",
      exports: {},
      files: ["src"],
      sideEffects: true,
      description: "short",
      license: "",
      repository: "http://example.test/repository",
      keywords: [],
    });

    expect(result).toEqual({
      ready: false,
      issues: [
        "invalid_package_name",
        "placeholder_version",
        "package_not_public",
        "invalid_module_type",
        "invalid_main_entry",
        "invalid_types_entry",
        "invalid_exports",
        "invalid_files_allowlist",
        "invalid_side_effects",
        "missing_description",
        "missing_license",
        "missing_repository",
        "missing_keywords",
      ],
    });
  });

  it.each(["1", "01.2.3", "1.2", "1.2.3.4", "v1.2.3"])(
    "rejects invalid semver %s",
    (version) => {
      const manifest = createReadyManifest();
      manifest.version = version;

      expect(inspectTypescriptSdkPublishReadiness(manifest).issues).toEqual([
        "invalid_version",
      ]);
    },
  );

  it("treats 0.0.0 prereleases as placeholder versions", () => {
    const manifest = createReadyManifest();
    manifest.version = "0.0.0-preview.1";

    expect(inspectTypescriptSdkPublishReadiness(manifest).issues).toEqual([
      "placeholder_version",
    ]);
  });

  it("rejects accessor-backed fields without evaluating them", () => {
    let reads = 0;
    const manifest = createReadyManifest();
    Object.defineProperty(manifest, "name", {
      enumerable: true,
      get() {
        reads += 1;
        throw new Error("sensitive manifest value");
      },
    });

    expect(inspectTypescriptSdkPublishReadiness(manifest)).toEqual({
      issues: ["unsafe_manifest"],
      ready: false,
    });
    expect(reads).toBe(0);
  });

  it("rejects proxies without invoking their traps", () => {
    let traps = 0;
    const manifest = new Proxy(createReadyManifest(), {
      get() {
        traps += 1;
        throw new Error("sensitive proxy value");
      },
      ownKeys() {
        traps += 1;
        throw new Error("sensitive proxy key");
      },
    });

    expect(inspectTypescriptSdkPublishReadiness(manifest)).toEqual({
      issues: ["unsafe_manifest"],
      ready: false,
    });
    expect(traps).toBe(0);
  });

  it.each([
    ["nested exports proxy", "exports"],
    ["files proxy", "files"],
    ["repository proxy", "repository"],
    ["keywords proxy", "keywords"],
  ] as const)("rejects a %s safely", (_label, field) => {
    const manifest = createReadyManifest();
    manifest[field] = new Proxy({}, {});

    expect(inspectTypescriptSdkPublishReadiness(manifest)).toEqual({
      issues: ["unsafe_manifest"],
      ready: false,
    });
  });

  it("rejects non-plain root and nested records", () => {
    expect(inspectTypescriptSdkPublishReadiness(new Date())).toEqual({
      issues: ["unsafe_manifest"],
      ready: false,
    });

    const manifest = createReadyManifest();
    manifest.exports = new (class ExportMap {
      ["."] = {
        types: "./dist/index.d.ts",
        import: "./dist/index.js",
      };
    })();
    expect(inspectTypescriptSdkPublishReadiness(manifest)).toEqual({
      issues: ["unsafe_manifest"],
      ready: false,
    });
  });

  it("never includes rejected manifest values in its result", () => {
    const sensitive = "registry-token-that-must-not-leak";
    const manifest = createReadyManifest();
    manifest.name = sensitive;
    manifest.repository = sensitive;

    const serialized = JSON.stringify(
      inspectTypescriptSdkPublishReadiness(manifest),
    );
    expect(serialized).not.toContain(sensitive);
  });

  it.each([
    "author",
    "bugs",
    "engines",
    "funding",
    "homepage",
    "packageManager",
  ])("rejects the unreviewed top-level field %s", (field) => {
    const manifest = createReadyManifest();
    manifest[field] = "sensitive-unreviewed-value";

    const result = inspectTypescriptSdkPublishReadiness(manifest);

    expect(result).toEqual({
      issues: ["unreviewed_manifest_field"],
      ready: false,
    });
    expect(JSON.stringify(result)).not.toContain("sensitive-unreviewed-value");
    expect(JSON.stringify(result)).not.toContain(field);
  });

  it("rejects scripts, including the repository build script, from a publishable tarball", () => {
    const changedBuild = createReadyManifest();
    changedBuild.scripts = { build: "tsc -p tsconfig.build.json" };
    expect(inspectTypescriptSdkPublishReadiness(changedBuild)).toEqual({
      issues: ["invalid_scripts"],
      ready: false,
    });

    const extraScript = createReadyManifest();
    extraScript.scripts = {
      build: "tsc -p tsconfig.build.json",
      test: "vitest run",
    };
    expect(inspectTypescriptSdkPublishReadiness(extraScript)).toEqual({
      issues: ["invalid_scripts"],
      ready: false,
    });
  });

  it.each([
    "preinstall",
    "install",
    "postinstall",
    "prepare",
    "prepublish",
    "prepublishOnly",
  ])("rejects the lifecycle script %s without echoing it", (script) => {
    const manifest = createReadyManifest();
    manifest.scripts = {
      build: "tsc -p tsconfig.build.json",
      [script]: "sensitive-lifecycle-command",
    };

    const result = inspectTypescriptSdkPublishReadiness(manifest);

    expect(result).toEqual({
      issues: ["invalid_scripts"],
      ready: false,
    });
    expect(JSON.stringify(result)).not.toContain(script);
    expect(JSON.stringify(result)).not.toContain("sensitive-lifecycle-command");
  });

  it.each([
    "bin",
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
    "bundledDependencies",
    "publishConfig",
  ])("rejects the unreviewed package surface %s", (field) => {
    const manifest = createReadyManifest();
    manifest[field] =
      field === "bundledDependencies"
        ? ["sensitive-package"]
        : { "sensitive-package": "registry-token-that-must-not-leak" };

    const result = inspectTypescriptSdkPublishReadiness(manifest);

    expect(result).toEqual({
      issues: ["unreviewed_manifest_field"],
      ready: false,
    });
    expect(JSON.stringify(result)).not.toContain(field);
    expect(JSON.stringify(result)).not.toContain("sensitive-package");
    expect(JSON.stringify(result)).not.toContain(
      "registry-token-that-must-not-leak",
    );
  });

  it("rejects accessor-backed scripts without evaluating them", () => {
    let reads = 0;
    const scripts = Object.create(null) as Record<string, unknown>;
    Object.defineProperty(scripts, "build", {
      enumerable: true,
      get() {
        reads += 1;
        throw new Error("sensitive build command");
      },
    });
    const manifest = createReadyManifest();
    manifest.scripts = scripts;

    expect(inspectTypescriptSdkPublishReadiness(manifest)).toEqual({
      issues: ["unsafe_manifest"],
      ready: false,
    });
    expect(reads).toBe(0);
  });

  it("rejects proxied scripts without invoking their traps", () => {
    let traps = 0;
    const manifest = createReadyManifest();
    manifest.scripts = new Proxy(
      {},
      {
        get() {
          traps += 1;
          throw new Error("sensitive script value");
        },
        ownKeys() {
          traps += 1;
          throw new Error("sensitive script key");
        },
      },
    );

    expect(inspectTypescriptSdkPublishReadiness(manifest)).toEqual({
      issues: ["unsafe_manifest"],
      ready: false,
    });
    expect(traps).toBe(0);
  });

  it("rejects unreviewed nested export and repository fields", () => {
    const exportsManifest = createReadyManifest();
    exportsManifest.exports = {
      ".": {
        types: "./dist/index.d.ts",
        import: "./dist/index.js",
        default: "./dist/index.js",
      },
    };
    expect(inspectTypescriptSdkPublishReadiness(exportsManifest).issues).toEqual([
      "invalid_exports",
    ]);

    const repositoryManifest = createReadyManifest();
    repositoryManifest.repository = {
      type: "git",
      url: "https://github.com/wheelrouter/ai-gateway.git",
      directory: "packages/typescript-sdk",
    };
    expect(inspectTypescriptSdkPublishReadiness(repositoryManifest).issues).toEqual([
      "missing_repository",
    ]);
  });
});
