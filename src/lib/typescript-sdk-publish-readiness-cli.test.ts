import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  parseTypescriptSdkPublishReadinessArgs,
  runTypescriptSdkPublishReadiness,
} from "../../scripts/check-typescript-sdk-publish-readiness";

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { force: true, recursive: true });
  }
});

function writeManifest(manifest: unknown): string {
  const directory = mkdtempSync(
    resolve(tmpdir(), "typescript-sdk-publish-readiness-"),
  );
  temporaryDirectories.push(directory);
  const path = resolve(directory, "package.json");
  writeFileSync(path, JSON.stringify(manifest));
  return path;
}

describe("TypeScript SDK publish-readiness CLI", () => {
  it("reports the checked-in private placeholder package without failing advisory mode", () => {
    const result = runTypescriptSdkPublishReadiness(
      parseTypescriptSdkPublishReadinessArgs([]),
    );
    const report = JSON.parse(result.output) as {
      issues: string[];
      ready: boolean;
    };

    expect(result.exitCode).toBe(0);
    expect(report.ready).toBe(false);
    expect(report.issues).toContain("placeholder_version");
    expect(report.issues).toContain("package_not_public");
  });

  it("fails strict mode when publication blockers remain", () => {
    const options = parseTypescriptSdkPublishReadinessArgs([
      "--require-publishable",
    ]);
    expect(runTypescriptSdkPublishReadiness(options).exitCode).toBe(1);
  });

  it("accepts an explicitly selected complete manifest without registry access", () => {
    const manifestPath = writeManifest({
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
    });
    const options = parseTypescriptSdkPublishReadinessArgs([
      "--manifest",
      manifestPath,
      "--require-publishable",
    ]);
    const result = runTypescriptSdkPublishReadiness(options);

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.output)).toEqual({ issues: [], ready: true });
  });

  it("uses fixed diagnostics for unreadable manifests and invalid arguments", () => {
    const path = resolve(tmpdir(), "missing-typescript-sdk-package.json");
    const result = runTypescriptSdkPublishReadiness({
      manifestPath: path,
      requirePublishable: true,
    });

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.output)).toEqual({
      issues: ["unreadable_manifest"],
      ready: false,
    });
    expect(() =>
      parseTypescriptSdkPublishReadinessArgs(["--manifest"]),
    ).toThrowError("missing_manifest_path");
    expect(() =>
      parseTypescriptSdkPublishReadinessArgs(["--unknown"]),
    ).toThrowError("unsupported_argument");
  });
});
