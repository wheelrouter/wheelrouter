import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { readTypeScriptSdkEvidenceJson } from "./typescript-sdk-evidence-file-reader";
import { buildTypeScriptSdkReleasePlan } from "./typescript-sdk-release-plan";
import { validateTypeScriptSdkReviewedArtifact } from "./typescript-sdk-reviewed-artifact";

const roots: string[] = [];
const script = resolve(process.cwd(), "scripts/stage-typescript-sdk.ts");
const publisherScript = resolve(process.cwd(), "scripts/publish-typescript-sdk.ts");

function git(cwd: string, args: string[]) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout.trim();
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "typescript-sdk-stage-cli-"));
  roots.push(root);
  const repository = join(root, "repo");
  const source = join(repository, "fixture-sdk");
  const output = join(root, "output");
  mkdirSync(join(source, "dist"), { recursive: true });
  mkdirSync(output);
  writeFileSync(join(source, "README.md"), "# Fixture SDK\n");
  writeFileSync(join(source, "dist/index.js"), "export const ok = true;\n");
  writeFileSync(join(source, "dist/index.d.ts"), "export declare const ok: true;\n");
  writeFileSync(join(source, "package.json"), JSON.stringify({
    name: "@wheelrouter/sdk",
    version: "0.0.0",
    private: true,
    type: "module",
    main: "./dist/index.js",
    types: "./dist/index.d.ts",
    exports: { ".": { types: "./dist/index.d.ts", import: "./dist/index.js" } },
    files: ["dist", "README.md"],
    sideEffects: false,
    scripts: { build: "tsc -p tsconfig.build.json" },
  }));
  git(repository, ["init", "-q"]);
  git(repository, ["config", "user.email", "fixture@example.invalid"]);
  git(repository, ["config", "user.name", "Fixture"]);
  git(repository, ["add", "."]);
  git(repository, ["commit", "-qm", "fixture"]);
  const revision = git(repository, ["rev-parse", "HEAD"]);
  const now = Date.now();
  const iso = (millis: number) => new Date(Math.floor(millis / 1000) * 1000).toISOString().replace(".000Z", "Z");
  const plan = buildTypeScriptSdkReleasePlan({
    package: "@wheelrouter/sdk",
    version: "1.0.0",
    registry: "https://registry.npmjs.org/",
    dist_tag: "latest",
    metadata: {
      description: "TypeScript SDK for the Wheelrouter AI Gateway",
      license: "MIT",
      repository: "https://github.com/wheelrouter/wheelrouter",
      keywords: ["ai-gateway", "typescript"],
    },
    metadata_approval: {
      status: "approved",
      reviewer_alias: "sdk-release-reviewer",
      reference_alias: "sdk-metadata-approval-fixture",
    },
    reviewed_application_revision: revision,
    release_owner: "sdk-release-operator",
    rollback_owner: "sdk-rollback-operator",
    approval_window: { starts_at: iso(now - 60_000), ends_at: iso(now + 3_600_000) },
    approved_at: iso(now),
  });
  const planPath = join(root, "plan.json");
  writeFileSync(planPath, JSON.stringify(plan));
  return { root, repository, source, output, revision, planPath };
}

function run(input: ReturnType<typeof fixture>, output = input.output) {
  return spawnSync(process.execPath, [
    "--import", "tsx", script,
    "--fixture-only",
    "--source-package-dir", input.source,
    "--release-plan", input.planPath,
    "--reviewed-application-revision", input.revision,
    "--artifact-output-dir", output,
  ], { cwd: process.cwd(), encoding: "utf8", env: { ...process.env, npm_config_audit: "false" } });
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { force: true, recursive: true });
});

describe("offline TypeScript SDK staging CLI", () => {
  it("packs and reviews an isolated clean fixture without publishing", () => {
    const input = fixture();
    const result = run(input);

    expect(result.status, result.stderr).toBe(0);
    const output = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(output).toMatchObject({
      stage: "prepared_not_published",
      publication_authorized: false,
    });
    const tarballPath = output.tarball_path;
    const reviewedArtifactPath = output.reviewed_artifact_path;
    expect(typeof tarballPath).toBe("string");
    expect(typeof reviewedArtifactPath).toBe("string");
    if (typeof tarballPath !== "string" || typeof reviewedArtifactPath !== "string") {
      throw new Error("staging output paths missing");
    }

    expect(readdirSync(input.output).sort()).toEqual([
      basename(reviewedArtifactPath),
      basename(tarballPath),
    ].sort());
    expect(resolve(tarballPath)).toBe(join(input.output, basename(tarballPath)));
    expect(resolve(reviewedArtifactPath)).toBe(join(input.output, basename(reviewedArtifactPath)));
    expect(statSync(tarballPath).mode & 0o777).toBe(0o600);
    expect(statSync(reviewedArtifactPath).mode & 0o777).toBe(0o600);

    const persistedArtifactBytes = readFileSync(reviewedArtifactPath);
    expect(output.reviewed_artifact_sha256).toBe(
      createHash("sha256").update(persistedArtifactBytes).digest("hex"),
    );
    const persistedArtifact = readTypeScriptSdkEvidenceJson(reviewedArtifactPath);
    const validatedArtifact = validateTypeScriptSdkReviewedArtifact(
      readTypeScriptSdkEvidenceJson(input.planPath),
      persistedArtifact,
    );
    expect(validatedArtifact).toMatchObject({
      stage: "packed_not_published",
      publication_authorized: false,
      completed_reference: null,
      plan_digest: output.plan_digest,
    });
    expect(readFileSync(tarballPath).length).toBeGreaterThan(0);

    const publisherDryRun = spawnSync(process.execPath, [
      "--import", "tsx", publisherScript,
      "--dry-run",
      "--tarball", tarballPath,
      "--release-plan", input.planPath,
      "--reviewed-artifact", reviewedArtifactPath,
      "--reviewed-worktree", input.repository,
    ], { cwd: process.cwd(), encoding: "utf8" });
    expect(publisherDryRun.status, publisherDryRun.stderr).toBe(0);
    expect(JSON.parse(publisherDryRun.stdout)).toMatchObject({
      ready: true,
      plan: {
        mode: "dry-run",
        binding: {
          plan_digest: output.plan_digest,
          artifact_digest: validatedArtifact.artifact_digest,
          publication_authorized: false,
        },
      },
    });
  });

  it("rejects a dirty fixture before creating an output artifact", () => {
    const input = fixture();
    writeFileSync(join(input.source, "dirty.txt"), "dirty\n");

    const result = run(input);

    expect(result.status).toBe(1);
    expect(JSON.parse(result.stderr)).toEqual({ error: "git_revision_not_clean" });
    expect(readdirSync(input.output)).toEqual([]);
  });
});
