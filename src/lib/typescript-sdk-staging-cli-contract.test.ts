import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const scriptPath = resolve(process.cwd(), "scripts/stage-typescript-sdk.ts");

function readScriptSource(): string {
  expect(
    existsSync(scriptPath),
    "scripts/stage-typescript-sdk.ts must exist before this contract can pass",
  ).toBe(true);
  return readFileSync(scriptPath, "utf8");
}

function expectOrdered(source: string, markers: readonly string[]): void {
  let previousIndex = -1;
  for (const marker of markers) {
    const index = source.indexOf(marker);
    expect(index, `missing required staging marker: ${marker}`).toBeGreaterThan(
      previousIndex,
    );
    previousIndex = index;
  }
}

describe("TypeScript SDK offline staging CLI source contract", () => {
  it("requires explicit source, plan, revision, and caller-owned output arguments", () => {
    const source = readScriptSource();

    for (const argument of [
      "--source-package-dir",
      "--release-plan",
      "--reviewed-application-revision",
      "--artifact-output-dir",
    ]) {
      expect(source).toContain(argument);
    }
    expect(source).toMatch(/invalid_cli_arguments|staging_cli_arguments_required/);
  });

  it("checks the observed clean revision before creating or writing staging files", () => {
    const source = readScriptSource();

    expectOrdered(source, [
      "verifyCleanRevision(options.sourcePackageDirectory",
      "const stagingDirectory = mkdtempSync",
    ]);
    expect(source).toMatch(/observed.*revision|revision.*observed/is);
    expect(source).toMatch(/worktree.*clean|clean.*worktree/is);
  });

  it("uses a private no-follow staging copy and rejects unsafe or occupied outputs", () => {
    const source = readScriptSource();

    expect(source).toContain("mkdtemp");
    expect(source).toContain("chmod");
    expect(source).toContain("O_NOFOLLOW");
    expect(source).toContain("lstat");
    expect(source).toMatch(/readdir|output.*empty|empty.*output/is);
    expect(source).toContain("copyTypeScriptSdkStagingFiles");
  });

  it("persists the tarball and reviewed artifact through the safe staging-output seam", () => {
    const source = readScriptSource();

    expect(source).toContain("#/lib/typescript-sdk-staging-output");
    expect(source).toContain("persistTypeScriptSdkStagingOutput");
    expectOrdered(source, [
      "buildTypeScriptSdkReviewedArtifact",
      "persistTypeScriptSdkStagingOutput",
      "process.stdout.write",
    ]);
    expect(source).toMatch(/tarball[_A-Za-z]*path/);
    expect(source).toMatch(/reviewed[_A-Za-z]*artifact[_A-Za-z]*path/);
    expect(source).toMatch(/reviewed[_A-Za-z]*artifact[_A-Za-z]*sha256/);
    expect(source).toMatch(/plan[_A-Za-z]*digest/);
    expect(source).toMatch(/publication_authorized[^\n]*false/);
  });

  it("delegates no-overwrite and partial-output cleanup to one transactional output operation", () => {
    const source = readScriptSource();

    expect(source).toContain("persistTypeScriptSdkStagingOutput");
    expect(source).not.toMatch(
      /writeExclusive\(\s*(?:publishedPath|join\(options\.artifactOutputDirectory)/,
    );
    expect(source).not.toMatch(/process\.stdout\.write[\s\S]*\bartifact\s*[,}]/);
    expect(source).toMatch(/artifact_output_invalid|staging_output_invalid/);
  });

  it("packs offline and validates the exact artifact through all reviewed contracts", () => {
    const source = readScriptSource();

    for (const argument of [
      "pack",
      "--offline",
      "--ignore-scripts",
      "--json",
      "--pack-destination",
    ]) {
      expect(source).toContain(argument);
    }
    for (const contract of [
      "parseTypeScriptSdkTarball",
      "validateTypeScriptSdkTarballEntries",
      "inspectTypescriptSdkPublishReadiness",
      "buildTypeScriptSdkReviewedArtifact",
    ]) {
      expect(source).toContain(contract);
    }
    expect(source).toMatch(/prepared_not_published/);
    expect(source).toMatch(/publication_authorized[^\n]*false/);
  });

  it("never publishes or uses an HTTP client", () => {
    const source = readScriptSource();

    expect(source).not.toMatch(/npm\s+publish|["'`]publish["'`]/);
    expect(source).not.toMatch(/\bfetch\s*\(|https?:\/\//);
    expect(source).not.toMatch(/\b(?:axios|undici|node-fetch)\b/);
  });
});
