import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  fstatSync,
  fsyncSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

import {
  TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_VALUE,
  evaluateTypeScriptSdkPublishAuthorization,
} from "#/lib/typescript-sdk-publish-authorization";
import { summarizeTypeScriptSdkArchiveEntries } from "#/lib/typescript-sdk-archive-summary";
import { readTypeScriptSdkEvidenceJson } from "#/lib/typescript-sdk-evidence-file-reader";
import { inspectTypescriptSdkPublishReadiness } from "#/lib/typescript-sdk-publish-readiness";
import {
  createTypeScriptSdkPublishImmutableSnapshotPlan,
} from "#/lib/typescript-sdk-publish-immutable-snapshot";
import { validateTypeScriptSdkTarballEntries } from "#/lib/typescript-sdk-tarball-entries";
import { validateTypeScriptSdkReleasePlan } from "#/lib/typescript-sdk-release-plan";
import { validateTypeScriptSdkReviewedArtifact } from "#/lib/typescript-sdk-reviewed-artifact";
import { validateTypeScriptSdkReviewedPublishBinding } from "#/lib/typescript-sdk-reviewed-publish-binding";
import { inspectTypeScriptSdkReviewedWorktree } from "#/lib/typescript-sdk-reviewed-worktree";
import {
  TYPESCRIPT_SDK_TARBALL_PARSER_LIMITS,
  parseTypeScriptSdkTarball,
} from "#/lib/typescript-sdk-tarball-parser";

type PublishMode = "dry-run" | "publish";

type PublishOptions = Readonly<{
  mode: PublishMode;
  tarball: string;
  releasePlan: string;
  reviewedArtifact: string;
  reviewedWorktree: string;
  authorized: boolean;
}>;

type TarballManifest = Readonly<{
  manifest: unknown;
  name: string | null;
  version: string | null;
  private: boolean | null;
}>;

const fixedErrors = new Set([
  "invalid_cli_arguments",
  "tarball_unreadable",
  "tarball_manifest_unreadable",
  "typescript_sdk_publish_tarball_contents_rejected",
  "sdk_manifest_not_publishable",
  "typescript_sdk_publish_evidence_invalid",
  "typescript_sdk_reviewed_worktree_invalid",
  "typescript_sdk_reviewed_publish_binding_invalid",
  "npm_publish_failed",
]);

function fail(code: string): void {
  process.stderr.write(`${JSON.stringify({ error: code })}\n`);
  process.exitCode = 1;
}

function parseArgs(args: string[]): PublishOptions {
  let mode: PublishMode | null = null;
  let tarball: string | null = null;
  let releasePlan: string | null = null;
  let reviewedArtifact: string | null = null;
  let reviewedWorktree: string | null = null;
  let authorized = false;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--dry-run" || argument === "--publish") {
      if (mode !== null) throw new Error("invalid_cli_arguments");
      mode = argument === "--dry-run" ? "dry-run" : "publish";
      continue;
    }
    if (argument === "--authorize-sdk-publish") {
      if (authorized) throw new Error("invalid_cli_arguments");
      authorized = true;
      continue;
    }

    const value = args[index + 1];
    if (!value) throw new Error("invalid_cli_arguments");
    if (argument === "--tarball" && tarball === null) {
      tarball = resolve(value);
    } else if (argument === "--release-plan" && releasePlan === null) {
      releasePlan = resolve(value);
    } else if (argument === "--reviewed-artifact" && reviewedArtifact === null) {
      reviewedArtifact = resolve(value);
    } else if (argument === "--reviewed-worktree" && reviewedWorktree === null) {
      reviewedWorktree = resolve(value);
    } else {
      throw new Error("invalid_cli_arguments");
    }
    index += 1;
  }

  if (
    mode === null ||
    tarball === null ||
    releasePlan === null ||
    reviewedArtifact === null ||
    reviewedWorktree === null ||
    (mode === "dry-run" && authorized)
  ) {
    throw new Error("invalid_cli_arguments");
  }

  return {
    authorized,
    mode,
    releasePlan,
    reviewedArtifact,
    reviewedWorktree,
    tarball,
  };
}

function readTarballManifest(bytes: Buffer | null): TarballManifest {
  if (!bytes) {
    throw new Error("tarball_manifest_unreadable");
  }

  let manifest: unknown;
  try {
    manifest = JSON.parse(bytes.toString("utf8")) as unknown;
  } catch {
    throw new Error("tarball_manifest_unreadable");
  }

  if (typeof manifest !== "object" || manifest === null || Array.isArray(manifest)) {
    return { manifest, name: null, private: null, version: null };
  }
  const record = manifest as Record<string, unknown>;
  return {
    manifest,
    name: typeof record.name === "string" ? record.name : null,
    private: typeof record.private === "boolean" ? record.private : null,
    version: typeof record.version === "string" ? record.version : null,
  };
}

function inspectTarballContents(bytes: Buffer) {
  const parsed = parseTypeScriptSdkTarball(bytes);
  if (!parsed.ready) {
    throw new Error("typescript_sdk_publish_tarball_contents_rejected");
  }
  const contents = validateTypeScriptSdkTarballEntries(parsed.entries);
  if (!contents.ready) throw new Error("typescript_sdk_publish_tarball_contents_rejected");
  return parsed;
}

function readReviewedTarball(path: string): { bytes: Buffer; stat: ReturnType<typeof fstatSync> } {
  let descriptor: number | null = null;
  try {
    descriptor = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    const before = fstatSync(descriptor);
    if (!before.isFile() || before.size <= 0 || before.size > TYPESCRIPT_SDK_TARBALL_PARSER_LIMITS.maxCompressedBytes) throw new Error("tarball_unreadable");
    const bytes = readFileSync(descriptor);
    const after = fstatSync(descriptor);
    if (before.dev !== after.dev || before.ino !== after.ino || before.size !== after.size || bytes.length !== after.size) throw new Error("tarball_unreadable");
    return { bytes, stat: after };
  } catch {
    throw new Error("tarball_unreadable");
  } finally {
    if (descriptor !== null) closeSync(descriptor);
  }
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function withPrivateSnapshot<T>(sourcePath: string, source: ReturnType<typeof readReviewedTarball>, callback: (path: string) => T): T {
  const directory = mkdtempSync(join(tmpdir(), "typescript-sdk-reviewed-snapshot-"));
  const snapshotPath = join(directory, "package.tgz");
  let descriptor: number | null = null;
  try {
    descriptor = openSync(snapshotPath, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600);
    writeFileSync(descriptor, source.bytes);
    fsyncSync(descriptor);
    closeSync(descriptor);
    descriptor = null;
    const snapshotStat = lstatSync(snapshotPath);
    const snapshotBytes = readFileSync(snapshotPath);
    const digest = sha256(source.bytes);
    createTypeScriptSdkPublishImmutableSnapshotPlan({
      reviewed_source: {
        path: sourcePath,
        device: source.stat.dev,
        inode: source.stat.ino,
        size_bytes: source.stat.size,
        file_type: "regular",
        symbolic_link: false,
        sha256: digest,
      },
      copied_artifact: {
        path: snapshotPath,
        device: snapshotStat.dev,
        inode: snapshotStat.ino,
        size_bytes: snapshotStat.size,
        file_type: snapshotStat.isFile() ? "regular" : "invalid",
        symbolic_link: snapshotStat.isSymbolicLink(),
        sha256: sha256(snapshotBytes),
      },
    });
    return callback(snapshotPath);
  } finally {
    if (descriptor !== null) closeSync(descriptor);
    rmSync(directory, { force: true, recursive: true });
  }
}

function run(options: PublishOptions): void {
  if (options.mode === "publish" && !options.authorized) {
    throw new Error("typescript_sdk_publish_authorization_required");
  }
  let releasePlanInput: unknown;
  let reviewedArtifactInput: unknown;
  try {
    releasePlanInput = readTypeScriptSdkEvidenceJson(options.releasePlan);
    reviewedArtifactInput = readTypeScriptSdkEvidenceJson(options.reviewedArtifact);
  } catch {
    throw new Error("typescript_sdk_publish_evidence_invalid");
  }
  let releasePlan;
  let reviewedArtifact;
  try {
    releasePlan = validateTypeScriptSdkReleasePlan(releasePlanInput);
    reviewedArtifact = validateTypeScriptSdkReviewedArtifact(releasePlan, reviewedArtifactInput);
  } catch {
    throw new Error("typescript_sdk_publish_evidence_invalid");
  }
  inspectTypeScriptSdkReviewedWorktree(
    options.reviewedWorktree,
    releasePlan.reviewed_application_revision,
  );
  const source = readReviewedTarball(options.tarball);
  const actualSha256 = sha256(source.bytes);
  const parsed = inspectTarballContents(source.bytes);
  const tarballManifest = readTarballManifest(parsed.package_manifest_bytes);
  const readiness = inspectTypescriptSdkPublishReadiness(tarballManifest.manifest);
  if (!readiness.ready || tarballManifest.private !== false) {
    throw new Error("sdk_manifest_not_publishable");
  }
  if (
    !parsed.package_manifest_bytes ||
    sha256(parsed.package_manifest_bytes) !== reviewedArtifact.generated_package_json_sha256
  ) throw new Error("typescript_sdk_reviewed_publish_binding_invalid");
  const manifest = tarballManifest.manifest as Record<string, unknown>;
  if (
    tarballManifest.name !== releasePlan.package ||
    tarballManifest.version !== releasePlan.version ||
    manifest.description !== releasePlan.metadata.description ||
    manifest.license !== releasePlan.metadata.license ||
    manifest.repository !== releasePlan.metadata.repository ||
    JSON.stringify(manifest.keywords) !== JSON.stringify(releasePlan.metadata.keywords)
  ) throw new Error("typescript_sdk_reviewed_publish_binding_invalid");
  const archive = summarizeTypeScriptSdkArchiveEntries(parsed.entries);
  const binding = validateTypeScriptSdkReviewedPublishBinding({
    release_plan: releasePlan,
    reviewed_artifact: reviewedArtifact,
    observed_tarball_sha256: actualSha256,
    observed_archive: archive,
  });

  const authorization = evaluateTypeScriptSdkPublishAuthorization({
    actualPackage: tarballManifest.name,
    actualSha256,
    actualVersion: tarballManifest.version,
    authorization:
      options.mode === "dry-run" || options.authorized
        ? TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_VALUE
        : null,
    distTag: binding.dist_tag,
    expectedPackage: binding.package,
    expectedSha256: binding.tarball_sha256,
    expectedVersion: binding.version,
    registry: binding.registry,
  });
  if (!authorization.allowed) {
    throw new Error(authorization.blocker?.code ?? "invalid_cli_arguments");
  }

  const plan = {
    mode: options.mode,
    package: tarballManifest.name,
    registry: binding.registry,
    sha256: actualSha256,
    tag: binding.dist_tag,
    version: tarballManifest.version,
    binding,
  };
  if (options.mode === "dry-run") {
    process.stdout.write(`${JSON.stringify({ plan, ready: true }, null, 2)}\n`);
    return;
  }

  inspectTypeScriptSdkReviewedWorktree(
    options.reviewedWorktree,
    releasePlan.reviewed_application_revision,
  );
  const published = withPrivateSnapshot(options.tarball, source, snapshotPath =>
    spawnSync(
      "npm",
      [
        "publish",
        snapshotPath,
        `--registry=${binding.registry}`,
        `--tag=${binding.dist_tag}`,
        "--access=public",
        "--provenance",
        "--ignore-scripts",
      ],
      { stdio: "ignore" },
    ),
  );
  if (published.error || published.status !== 0) {
    throw new Error("npm_publish_failed");
  }
  process.stdout.write(`${JSON.stringify({ published: true, plan }, null, 2)}\n`);
}

function main(): void {
  try {
    run(parseArgs(process.argv.slice(2)));
  } catch (error) {
    const code =
      error instanceof Error &&
      (fixedErrors.has(error.message) ||
        error.message.startsWith("typescript_sdk_publish_"))
        ? error.message
        : "invalid_cli_arguments";
    fail(code);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
