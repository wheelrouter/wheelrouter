import { createHash } from "node:crypto";
import {
  chmodSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { summarizeTypeScriptSdkArchiveEntries } from "./typescript-sdk-archive-summary";
import { buildTypeScriptSdkReleasePlan } from "./typescript-sdk-release-plan";
import { buildTypeScriptSdkReviewedArtifact } from "./typescript-sdk-reviewed-artifact";
import { parseTypeScriptSdkTarball } from "./typescript-sdk-tarball-parser";

const repositoryRoot = process.cwd();
const scriptPath = resolve(repositoryRoot, "scripts/publish-typescript-sdk.ts");
const sandbox = mkdtempSync(resolve(tmpdir(), "typescript-sdk-publish-guard-"));
const fakeBin = resolve(sandbox, "bin");
const npmInvocation = resolve(sandbox, "npm-invoked");
const reviewedWorktree = resolve(sandbox, "reviewed-worktree");
const registry = "https://registry.npmjs.org/";
const secretToken = "npm_secret_must_not_leak";
let reviewedRevision = "";

function createTarball(
  name: string,
  manifest: Record<string, unknown>,
  options: Readonly<{
    extraPackageFiles?: Readonly<Record<string, string>>;
  }> = {},
): { path: string; sha256: string } {
  const root = resolve(sandbox, name);
  const packageDirectory = resolve(root, "package");
  const tarballPath = resolve(sandbox, `${name}.tgz`);
  mkdirSync(packageDirectory, { recursive: true });
  writeFileSync(
    resolve(packageDirectory, "package.json"),
    `${JSON.stringify(manifest)}\n`,
  );
  writeFileSync(resolve(packageDirectory, "README.md"), "# SDK\n");
  mkdirSync(resolve(packageDirectory, "dist"), { recursive: true });
  writeFileSync(resolve(packageDirectory, "dist/index.js"), "export {};\n");
  writeFileSync(resolve(packageDirectory, "dist/index.d.ts"), "export {};\n");

  for (const [relativePath, contents] of Object.entries(
    options.extraPackageFiles ?? {},
  )) {
    const target = resolve(packageDirectory, relativePath);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, contents);
  }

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
      ...Object.keys(options.extraPackageFiles ?? {}).map(path => `package/${path}`),
    ],
    { encoding: "utf8" },
  );
  expect(archive.status, archive.stderr).toBe(0);
  const sha256 = createHash("sha256")
    .update(readFileSync(tarballPath))
    .digest("hex");
  return { path: tarballPath, sha256 };
}

function runGuard(
  args: string[],
  environment: Record<string, string | undefined> = {},
) {
  rmSync(npmInvocation, { force: true });
  return spawnSync(
    process.execPath,
    ["--import", "tsx", scriptPath, ...args],
    {
      cwd: repositoryRoot,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${fakeBin}:${process.env.PATH ?? ""}`,
        NODE_AUTH_TOKEN: secretToken,
        ...environment,
      },
    },
  );
}

function createReviewedEvidence(
  name: string,
  tarball: Readonly<{ path: string; sha256: string }>,
  options: Readonly<{ reviewedTarballSha256?: string }> = {},
) {
  const tarballBytes = readFileSync(tarball.path);
  const parsed = parseTypeScriptSdkTarball(tarballBytes);
  expect(parsed.ready).toBe(true);
  if (!parsed.ready || parsed.package_manifest_bytes === null) {
    throw new Error("test_tarball_parse_failed");
  }
  let archive: Readonly<{
    entry_count: number;
    total_size_bytes: number;
    entries_digest: string;
  }>;
  try {
    archive = summarizeTypeScriptSdkArchiveEntries(parsed.entries);
  } catch {
    // Unsafe-archive fixtures still need a structurally valid reviewed artifact
    // so the publisher itself reaches and rejects the archive allowlist.
    archive = {
      entry_count: parsed.entries.length,
      total_size_bytes: parsed.entries.reduce((total, entry) => total + entry.size, 0),
      entries_digest: "d".repeat(64),
    };
  }
  const plan = buildTypeScriptSdkReleasePlan({
    package: "@wheelrouter/sdk",
    version: "1.0.0",
    registry,
    dist_tag: "latest",
    metadata: {
      description: "TypeScript client for the WheelRouter AI Gateway.",
      license: "MIT",
      repository: "https://github.com/wheelrouter/ai-gateway.git",
      keywords: ["ai-gateway", "typescript"],
    },
    metadata_approval: {
      status: "approved",
      reviewer_alias: "sdk-release-reviewer",
      reference_alias: "sdk-metadata-approval-fixture",
    },
    reviewed_application_revision: reviewedRevision,
    release_owner: "sdk-release-operator",
    rollback_owner: "sdk-rollback-operator",
    approval_window: {
      starts_at: "2026-09-27T00:00:00Z",
      ends_at: "2026-09-27T23:59:59Z",
    },
    approved_at: "2026-09-27T00:30:00Z",
  });
  const reviewedArtifact = buildTypeScriptSdkReviewedArtifact(plan, {
    observed_application_revision: reviewedRevision,
    worktree_clean: true,
    generated_package_json_sha256: createHash("sha256")
      .update(parsed.package_manifest_bytes)
      .digest("hex"),
    tarball_sha256: options.reviewedTarballSha256 ?? tarball.sha256,
    archive,
    pack_tool: { name: "npm", version: "11.6.1" },
    created_at: "2026-09-27T01:00:00Z",
  });
  const planPath = resolve(sandbox, `${name}-release-plan.json`);
  const artifactPath = resolve(sandbox, `${name}-reviewed-artifact.json`);
  writeFileSync(planPath, `${JSON.stringify(plan)}\n`, { mode: 0o600 });
  writeFileSync(artifactPath, `${JSON.stringify(reviewedArtifact)}\n`, {
    mode: 0o600,
  });
  return { planPath, artifactPath };
}

function reviewedArguments(
  name: string,
  tarball: Readonly<{ path: string; sha256: string }>,
  options: Readonly<{ reviewedTarballSha256?: string }> = {},
) {
  const evidence = createReviewedEvidence(name, tarball, options);
  return [
    "--tarball",
    tarball.path,
    "--release-plan",
    evidence.planPath,
    "--reviewed-artifact",
    evidence.artifactPath,
    "--reviewed-worktree",
    reviewedWorktree,
  ];
}

function expectRejectedWithoutNpm(
  result: ReturnType<typeof runGuard>,
  diagnostic: string,
) {
  const output = `${result.stdout}${result.stderr}`;
  expect(result.status).not.toBe(0);
  expect(output).toContain(diagnostic);
  expect(output).not.toContain(secretToken);
  expect(() => readFileSync(npmInvocation)).toThrow();
}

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

beforeAll(() => {
  mkdirSync(fakeBin, { recursive: true });
  const fakeNpm = resolve(fakeBin, "npm");
  writeFileSync(fakeNpm, `#!/bin/sh\nprintf invoked > '${npmInvocation}'\nexit 97\n`);
  chmodSync(fakeNpm, 0o755);

  mkdirSync(reviewedWorktree, { recursive: true });
  expect(spawnSync("git", ["init", "-q"], { cwd: reviewedWorktree }).status).toBe(0);
  writeFileSync(resolve(reviewedWorktree, "reviewed.txt"), "reviewed\n");
  expect(spawnSync("git", ["add", "reviewed.txt"], { cwd: reviewedWorktree }).status).toBe(0);
  expect(
    spawnSync(
      "git",
      [
        "-c",
        "user.name=SDK Fixture",
        "-c",
        "user.email=sdk-fixture@example.invalid",
        "commit",
        "-q",
        "-m",
        "reviewed fixture",
      ],
      { cwd: reviewedWorktree },
    ).status,
  ).toBe(0);
  const revision = spawnSync("git", ["rev-parse", "HEAD"], {
    cwd: reviewedWorktree,
    encoding: "utf8",
  });
  expect(revision.status).toBe(0);
  reviewedRevision = revision.stdout.trim();
});

afterAll(() => {
  rmSync(sandbox, { force: true, recursive: true });
});

describe("TypeScript SDK publish CLI fail-closed contract", () => {
  it("requires an explicit dry-run or publish mode before any npm command", () => {
    const artifact = createTarball("no-mode", publishableManifest);
    const result = runGuard(reviewedArguments("no-mode", artifact));

    expectRejectedWithoutNpm(result, "invalid_cli_arguments");
  });

  it("treats dry-run as an offline plan rather than publish authorization", () => {
    const artifact = createTarball("dry-run", publishableManifest);
    const result = runGuard([
      "--dry-run",
      ...reviewedArguments("dry-run", artifact),
    ]);

    expect(result.status, `${result.stdout}${result.stderr}`).toBe(0);
    expect(`${result.stdout}${result.stderr}`).toContain('"mode": "dry-run"');
    expect(() => readFileSync(npmInvocation)).toThrow();
  });

  it.each([
    ["environment-file", { extraPackageFiles: { ".env": "SDK_TOKEN=redacted\n" } }],
    ["source-file", { extraPackageFiles: { "src/index.ts": "export {};\n" } }],
    ["test-file", { extraPackageFiles: { "tests/sdk.test.ts": "export {};\n" } }],
  ] as const)(
    "rejects the non-allowlisted %s tarball in both modes before npm",
    (_name, fixtureOptions) => {
      const artifact = createTarball(
        `unsafe-${_name}`,
        publishableManifest,
        fixtureOptions,
      );

      for (const mode of ["--dry-run", "--publish"] as const) {
        const result = runGuard([
          mode,
          ...(mode === "--publish" ? ["--authorize-sdk-publish"] : []),
          ...reviewedArguments(`unsafe-${_name}-${mode.slice(2)}`, artifact),
        ]);

        expectRejectedWithoutNpm(
          result,
          "typescript_sdk_publish_tarball_contents_rejected",
        );
      }
    },
  );

  it.each(["--dry-run", "--publish"] as const)(
    "rejects a manifest without the exact dist allowlist in %s mode before npm",
    (mode) => {
      const artifact = createTarball("missing-dist-allowlist", {
        ...publishableManifest,
        files: ["README.md"],
      });
      const result = runGuard([
        mode,
        ...(mode === "--publish" ? ["--authorize-sdk-publish"] : []),
        ...reviewedArguments(`missing-dist-allowlist-${mode.slice(2)}`, artifact),
      ]);

      expectRejectedWithoutNpm(
        result,
        "sdk_manifest_not_publishable",
      );
    },
  );

  it("rejects publish mode without the exact current-operation authorization", () => {
    const artifact = createTarball("missing-authorization", publishableManifest);
    const result = runGuard([
      "--publish",
      ...reviewedArguments("missing-authorization", artifact),
    ]);

    expectRejectedWithoutNpm(
      result,
      "typescript_sdk_publish_authorization_required",
    );
  });

  it("rejects a reviewed-artifact checksum mismatch", () => {
    const artifact = createTarball("hash-mismatch", publishableManifest);
    const result = runGuard(
      [
        "--publish",
        "--authorize-sdk-publish",
        ...reviewedArguments("hash-mismatch", artifact, {
          reviewedTarballSha256: "0".repeat(64),
        }),
      ],
      {},
    );

    expectRejectedWithoutNpm(
      result,
      "typescript_sdk_reviewed_publish_binding_invalid",
    );
  });

  it.each([
    ["private-package", { ...publishableManifest, private: true }],
    ["placeholder-version", { ...publishableManifest, version: "0.0.0" }],
  ])("rejects the non-publishable %s tarball", (name, manifest) => {
    const artifact = createTarball(name, manifest);
    const result = runGuard(
      [
        "--publish",
        "--authorize-sdk-publish",
        ...reviewedArguments(`non-publishable-${name}`, artifact),
      ],
      {},
    );

    expectRejectedWithoutNpm(result, "sdk_manifest_not_publishable");
  });

  it("pins publication to the reviewed tarball and mandatory npm controls", () => {
    const source = readFileSync(scriptPath, "utf8");

    expect(source).toContain("--authorize-sdk-publish");
    expect(source).toContain("TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_VALUE");
    expect(source).toContain("--tarball");
    expect(source).toContain("--release-plan");
    expect(source).toContain("--reviewed-artifact");
    expect(source).toContain("--reviewed-worktree");
    expect(source).not.toContain("--expected-sha256");
    expect(source).not.toContain("--expected-package");
    expect(source).not.toContain("--version");
    expect(source).toContain("--access");
    expect(source).toContain("public");
    expect(source).toContain("--provenance");
    expect(source).toContain("--ignore-scripts");
    expect(source).toMatch(
      /spawnSync\(\s*["']npm["']\s*,\s*\[[\s\S]*?["']publish["'][\s\S]*?snapshotPath/,
    );
    expect(source).not.toMatch(
      /spawnSync\(\s*["']npm["']\s*,\s*\[[\s\S]*?["']publish["'][\s\S]*?options\.tarball/,
    );
    expect(source).not.toMatch(/npm["']?\s*,?\s*\[[\s\S]*?["']pack["']/);
  });
});
