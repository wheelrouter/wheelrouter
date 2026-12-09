import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { summarizeTypeScriptSdkArchiveEntries } from "./typescript-sdk-archive-summary";
import { buildTypeScriptSdkReleasePlan } from "./typescript-sdk-release-plan";
import { buildTypeScriptSdkReviewedArtifact } from "./typescript-sdk-reviewed-artifact";
import { parseTypeScriptSdkTarball } from "./typescript-sdk-tarball-parser";

const repositoryRoot = process.cwd();
const scriptPath = resolve(repositoryRoot, "scripts/publish-typescript-sdk.ts");
const sandbox = mkdtempSync(resolve(tmpdir(), "typescript-sdk-snapshot-cli-"));
const fakeBin = resolve(sandbox, "bin");
const fakeNpmPath = resolve(fakeBin, "npm");
const fakeGitPath = resolve(fakeBin, "git");
const npmInvocationPath = resolve(sandbox, "npm-invocation.json");
const dryRunTempRoot = resolve(sandbox, "dry-run-tmp");
const registry = "https://registry.npmjs.org/";
const reviewedRevision = "a".repeat(40);

const publishableManifest = {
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
  repository: "https://github.com/wheelrouter/ai-gateway.git",
  keywords: ["ai-gateway", "typescript"],
};

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function createTarball(name: string) {
  const root = resolve(sandbox, name);
  const packageDirectory = resolve(root, "package");
  const tarballPath = resolve(sandbox, `${name}.tgz`);
  mkdirSync(resolve(packageDirectory, "dist"), { recursive: true });
  writeFileSync(
    resolve(packageDirectory, "package.json"),
    `${JSON.stringify(publishableManifest)}\n`,
  );
  writeFileSync(resolve(packageDirectory, "README.md"), "# SDK\n");
  writeFileSync(resolve(packageDirectory, "dist/index.js"), "export {};\n");
  writeFileSync(
    resolve(packageDirectory, "dist/index.d.ts"),
    "export {};\n",
  );

  const archive = spawnSync(
    "tar",
    [
      "--format=ustar",
      "-czf",
      tarballPath,
      "-C",
      root,
      "package/package.json",
      "package/README.md",
      "package/dist/index.js",
      "package/dist/index.d.ts",
    ],
    { encoding: "utf8" },
  );
  expect(archive.status, archive.stderr).toBe(0);
  const reviewedBytes = readFileSync(tarballPath);
  const parsed = parseTypeScriptSdkTarball(reviewedBytes);
  expect(parsed.ready).toBe(true);
  if (!parsed.ready || parsed.package_manifest_bytes === null) {
    throw new Error("test_tarball_parse_failed");
  }
  const releasePlan = buildTypeScriptSdkReleasePlan({
    package: publishableManifest.name,
    version: publishableManifest.version,
    registry,
    dist_tag: "latest",
    metadata: {
      description: publishableManifest.description,
      license: publishableManifest.license,
      repository: publishableManifest.repository,
      keywords: publishableManifest.keywords,
    },
    metadata_approval: {
      status: "approved",
      reviewer_alias: "sdk-release-reviewer",
      reference_alias: "sdk-metadata-approval-2026-09",
    },
    reviewed_application_revision: reviewedRevision,
    release_owner: "sdk-release-operator",
    rollback_owner: "sdk-rollback-operator",
    approval_window: {
      starts_at: "2026-09-27T00:00:00Z",
      ends_at: "2026-09-27T02:00:00Z",
    },
    approved_at: "2026-09-27T00:10:00Z",
  });
  const reviewedArtifact = buildTypeScriptSdkReviewedArtifact(releasePlan, {
    observed_application_revision: reviewedRevision,
    worktree_clean: true,
    generated_package_json_sha256: sha256(parsed.package_manifest_bytes),
    tarball_sha256: sha256(reviewedBytes),
    archive: summarizeTypeScriptSdkArchiveEntries(parsed.entries),
    pack_tool: { name: "npm", version: "11.6.1" },
    created_at: "2026-09-27T01:00:00Z",
  });
  const evidenceDirectory = resolve(sandbox, `${name}-evidence`);
  const reviewedWorktree = resolve(sandbox, `${name}-worktree`);
  const releasePlanPath = resolve(evidenceDirectory, "release-plan.json");
  const reviewedArtifactPath = resolve(
    evidenceDirectory,
    "reviewed-artifact.json",
  );
  mkdirSync(evidenceDirectory, { recursive: true });
  mkdirSync(reviewedWorktree, { recursive: true });
  writeFileSync(releasePlanPath, `${JSON.stringify(releasePlan)}\n`);
  writeFileSync(reviewedArtifactPath, `${JSON.stringify(reviewedArtifact)}\n`);
  return {
    path: tarballPath,
    reviewedBytes,
    reviewedSha256: sha256(reviewedBytes),
    releasePlanPath,
    reviewedArtifactPath,
    reviewedWorktree,
  };
}

function guardArguments(
  artifact: ReturnType<typeof createTarball>,
  mode: "--dry-run" | "--publish",
) {
  return [
    mode,
    "--tarball",
    artifact.path,
    "--release-plan",
    artifact.releasePlanPath,
    "--reviewed-artifact",
    artifact.reviewedArtifactPath,
    "--reviewed-worktree",
    artifact.reviewedWorktree,
  ];
}

function runGuard(
  args: string[],
  artifact: ReturnType<typeof createTarball>,
  options: Readonly<{ mutateSourceWhenNpmStarts?: boolean }> = {},
) {
  return spawnSync(process.execPath, ["--import", "tsx", scriptPath, ...args], {
    cwd: repositoryRoot,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${fakeBin}:${process.env.PATH ?? ""}`,
      TMPDIR: dryRunTempRoot,
      SDK_TEST_INVOCATION_PATH: npmInvocationPath,
      SDK_TEST_MUTATE_SOURCE:
        options.mutateSourceWhenNpmStarts === true ? "1" : "0",
      SDK_TEST_SOURCE_TARBALL: artifact.path,
    },
  });
}

beforeAll(() => {
  mkdirSync(fakeBin, { recursive: true });
  mkdirSync(dryRunTempRoot, { recursive: true });
  writeFileSync(
    fakeNpmPath,
    `#!/usr/bin/env node
const { createHash } = require("node:crypto");
const { readFileSync, writeFileSync } = require("node:fs");
const args = process.argv.slice(2);
const publishTarget = args[1];
if (process.env.SDK_TEST_MUTATE_SOURCE === "1") {
  writeFileSync(process.env.SDK_TEST_SOURCE_TARBALL, "attacker replacement after review");
}
const publishedBytes = readFileSync(publishTarget);
writeFileSync(process.env.SDK_TEST_INVOCATION_PATH, JSON.stringify({
  args,
  publishTarget,
  publishedSha256: createHash("sha256").update(publishedBytes).digest("hex"),
  publishedSize: publishedBytes.length,
}));
`,
  );
  chmodSync(fakeNpmPath, 0o755);
  writeFileSync(
    fakeGitPath,
    `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.at(-2) === "rev-parse" && args.at(-1) === "--show-toplevel") {
  process.stdout.write(args[1] + "\\n");
  process.exit(0);
}
if (args.at(-2) === "rev-parse" && args.at(-1) === "HEAD") {
  process.stdout.write("${reviewedRevision}\\n");
  process.exit(0);
}
if (args.at(-2) === "--porcelain=v1" && args.at(-1) === "--untracked-files=all") {
  process.exit(0);
}
process.stderr.write("unexpected fake git invocation: " + JSON.stringify(args));
process.exit(64);
`,
  );
  chmodSync(fakeGitPath, 0o755);
});

beforeEach(() => {
  rmSync(npmInvocationPath, { force: true });
  rmSync(dryRunTempRoot, { force: true, recursive: true });
  mkdirSync(dryRunTempRoot, { recursive: true });
});

afterAll(() => {
  rmSync(sandbox, { force: true, recursive: true });
});

describe("TypeScript SDK publish snapshot CLI", () => {
  it("keeps dry-run offline without npm invocation or snapshot evidence", () => {
    const artifact = createTarball("dry-run-snapshot");
    const result = runGuard(guardArguments(artifact, "--dry-run"), artifact);

    expect(result.status, `${result.stdout}${result.stderr}`).toBe(0);
    expect(`${result.stdout}${result.stderr}`).toContain('"mode": "dry-run"');
    expect(() => readFileSync(npmInvocationPath)).toThrow();
    const temporaryArtifacts = readdirSync(dryRunTempRoot, {
      recursive: true,
    }).map(String);
    expect(
      temporaryArtifacts.filter(
        entry => entry.endsWith(".tgz") || entry.includes("reviewed-snapshot"),
      ),
    ).toEqual([]);
  });

  it("does not create or publish a snapshot without explicit authorization", () => {
    const artifact = createTarball("unauthorized-snapshot");
    const result = runGuard(guardArguments(artifact, "--publish"), artifact);

    expect(result.status).not.toBe(0);
    expect(`${result.stdout}${result.stderr}`).toContain(
      "typescript_sdk_publish_authorization_required",
    );
    expect(() => readFileSync(npmInvocationPath)).toThrow();
  });

  it("publishes reviewed bytes from a non-original snapshot with mandatory controls", () => {
    const artifact = createTarball("authorized-snapshot");
    const result = runGuard(
      [
        "--publish",
        "--authorize-sdk-publish",
        ...guardArguments(artifact, "--publish").slice(1),
      ],
      artifact,
      { mutateSourceWhenNpmStarts: true },
    );

    expect(result.status, `${result.stdout}${result.stderr}`).toBe(0);
    const invocation = JSON.parse(readFileSync(npmInvocationPath, "utf8")) as {
      args: string[];
      publishTarget: string;
      publishedSha256: string;
      publishedSize: number;
    };
    expect(invocation.args[0]).toBe("publish");
    expect(invocation.publishTarget).not.toBe(artifact.path);
    expect(invocation.publishedSha256).toBe(artifact.reviewedSha256);
    expect(invocation.publishedSize).toBe(artifact.reviewedBytes.length);
    expect(invocation.args).toEqual(
      expect.arrayContaining([
        `--registry=${registry}`,
        "--tag=latest",
        "--access=public",
        "--provenance",
        "--ignore-scripts",
      ]),
    );
    expect(readFileSync(artifact.path, "utf8")).toBe(
      "attacker replacement after review",
    );
  });
});
