import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readFileSync,
  realpathSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

import { inspectTypescriptSdkPublishReadiness } from "#/lib/typescript-sdk-publish-readiness";
import { summarizeTypeScriptSdkArchiveEntries } from "#/lib/typescript-sdk-archive-summary";
import { readTypeScriptSdkEvidenceJson } from "#/lib/typescript-sdk-evidence-file-reader";
import { validateTypeScriptSdkReleasePlan } from "#/lib/typescript-sdk-release-plan";
import { buildTypeScriptSdkReviewedArtifact } from "#/lib/typescript-sdk-reviewed-artifact";
import { copyTypeScriptSdkStagingFiles } from "#/lib/typescript-sdk-staging-files";
import { buildTypeScriptSdkStagingManifest } from "#/lib/typescript-sdk-staging-manifest";
import { persistTypeScriptSdkStagingOutput } from "#/lib/typescript-sdk-staging-output";
import { validateTypeScriptSdkTarballEntries } from "#/lib/typescript-sdk-tarball-entries";
import {
  TYPESCRIPT_SDK_TARBALL_PARSER_LIMITS,
  parseTypeScriptSdkTarball,
} from "#/lib/typescript-sdk-tarball-parser";

type Options = Readonly<{
  fixtureOnly: true;
  sourcePackageDirectory: string;
  releasePlanPath: string;
  reviewedRevision: string;
  artifactOutputDirectory: string;
}>;

const SHA1 = /^[0-9a-f]{40}$/;
const fixedErrors = new Set([
  "invalid_cli_arguments",
  "release_plan_invalid",
  "source_package_invalid",
  "git_revision_not_clean",
  "artifact_output_invalid",
  "staging_copy_invalid",
  "npm_pack_failed",
  "packed_artifact_invalid",
  "typescript_sdk_staging_output_invalid",
]);

function fail(code: string): never {
  throw new Error(code);
}

function parseArgs(args: readonly string[]): Options {
  if (args[0] !== "--fixture-only") fail("invalid_cli_arguments");
  const values = new Map<string, string>();
  const allowed = new Set([
    "--source-package-dir",
    "--release-plan",
    "--reviewed-application-revision",
    "--artifact-output-dir",
  ]);
  for (let index = 1; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (!key || !value || !allowed.has(key) || values.has(key)) fail("invalid_cli_arguments");
    values.set(key, value);
  }
  if (values.size !== allowed.size) fail("invalid_cli_arguments");
  const reviewedRevision = values.get("--reviewed-application-revision") ?? "";
  if (!SHA1.test(reviewedRevision)) fail("invalid_cli_arguments");
  return Object.freeze({
    fixtureOnly: true,
    sourcePackageDirectory: resolve(values.get("--source-package-dir") ?? ""),
    releasePlanPath: resolve(values.get("--release-plan") ?? ""),
    reviewedRevision,
    artifactOutputDirectory: resolve(values.get("--artifact-output-dir") ?? ""),
  });
}

function readBoundedRegularFile(path: string, maxBytes: number, code: string): Buffer {
  let descriptor: number | null = null;
  try {
    descriptor = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    const before = fstatSync(descriptor);
    if (!before.isFile() || before.nlink !== 1 || before.size <= 0 || before.size > maxBytes) fail(code);
    const bytes = readFileSync(descriptor);
    const after = fstatSync(descriptor);
    if (
      before.dev !== after.dev ||
      before.ino !== after.ino ||
      before.size !== after.size ||
      bytes.length !== after.size
    ) fail(code);
    return bytes;
  } catch (error) {
    if (error instanceof Error && error.message === code) throw error;
    return fail(code);
  } finally {
    if (descriptor !== null) closeSync(descriptor);
  }
}

function readJson(path: string, code: string): unknown {
  try {
    return readTypeScriptSdkEvidenceJson(path);
  } catch {
    return fail(code);
  }
}

function runGit(directory: string, args: readonly string[]): string {
  const result = spawnSync("git", ["-C", directory, ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_TERMINAL_PROMPT: "0",
    },
    stdio: ["ignore", "pipe", "ignore"],
  });
  if (result.error || result.status !== 0 || typeof result.stdout !== "string") fail("git_revision_not_clean");
  return result.stdout.trim();
}

function verifyCleanRevision(sourceDirectory: string, expectedRevision: string): string {
  const canonicalSource = realpathSync(sourceDirectory);
  const root = realpathSync(resolve(runGit(sourceDirectory, ["rev-parse", "--show-toplevel"])));
  const relativeSource = relative(root, canonicalSource);
  if (relativeSource === "" || relativeSource === ".." || relativeSource.startsWith(`..${sep}`)) {
    fail("git_revision_not_clean");
  }
  const observed = runGit(root, ["rev-parse", "HEAD"]);
  if (observed !== expectedRevision) fail("git_revision_not_clean");
  if (runGit(root, ["status", "--porcelain=v1", "--untracked-files=all"]) !== "") {
    fail("git_revision_not_clean");
  }
  return root;
}

function verifyEmptyOutputDirectory(path: string): void {
  try {
    const stat = lstatSync(path);
    if (!stat.isDirectory() || stat.isSymbolicLink() || readdirSync(path).length !== 0) fail("artifact_output_invalid");
  } catch (error) {
    if (error instanceof Error && error.message === "artifact_output_invalid") throw error;
    fail("artifact_output_invalid");
  }
}

function sha256(bytes: Buffer | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function writeExclusive(path: string, bytes: Buffer | string): void {
  let descriptor: number | null = null;
  try {
    descriptor = openSync(
      path,
      constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0),
      0o600,
    );
    writeFileSync(descriptor, bytes);
  } finally {
    if (descriptor !== null) closeSync(descriptor);
  }
}

function npmVersion(): string {
  const result = spawnSync("npm", ["--version"], {
    encoding: "utf8",
    env: { PATH: process.env.PATH ?? "" },
    stdio: ["ignore", "pipe", "ignore"],
  });
  if (result.error || result.status !== 0 || typeof result.stdout !== "string") fail("npm_pack_failed");
  return result.stdout.trim();
}

function run(options: Options): void {
  const releasePlan = validateTypeScriptSdkReleasePlan(readJson(options.releasePlanPath, "release_plan_invalid"));
  if (releasePlan.reviewed_application_revision !== options.reviewedRevision) fail("git_revision_not_clean");
  const gitRoot = verifyCleanRevision(options.sourcePackageDirectory, options.reviewedRevision);
  if (options.sourcePackageDirectory === resolve(gitRoot, "packages/typescript-sdk")) fail("source_package_invalid");
  if (
    options.artifactOutputDirectory === gitRoot ||
    options.artifactOutputDirectory.startsWith(`${gitRoot}${sep}`)
  ) fail("artifact_output_invalid");
  verifyEmptyOutputDirectory(options.artifactOutputDirectory);

  const sourceManifest = readJson(join(options.sourcePackageDirectory, "package.json"), "source_package_invalid");
  const stagingManifest = buildTypeScriptSdkStagingManifest(sourceManifest, releasePlan);
  const generatedPackageJson = `${JSON.stringify(stagingManifest, null, 2)}\n`;
  const packVersion = npmVersion();

  const stagingDirectory = mkdtempSync(join(tmpdir(), "typescript-sdk-offline-stage-"));
  const packDirectory = mkdtempSync(join(tmpdir(), "typescript-sdk-offline-pack-"));
  chmodSync(stagingDirectory, 0o700);
  chmodSync(packDirectory, 0o700);
  try {
    try {
      copyTypeScriptSdkStagingFiles(options.sourcePackageDirectory, stagingDirectory);
      writeExclusive(join(stagingDirectory, "package.json"), generatedPackageJson);
    } catch {
      fail("staging_copy_invalid");
    }

    const packed = spawnSync(
      "npm",
      [
        "pack",
        ".",
        "--offline",
        "--ignore-scripts",
        "--json",
        "--pack-destination",
        packDirectory,
      ],
      {
        cwd: stagingDirectory,
        encoding: "utf8",
        env: { HOME: stagingDirectory, PATH: process.env.PATH ?? "" },
        stdio: ["ignore", "pipe", "ignore"],
      },
    );
    if (packed.error || packed.status !== 0) fail("npm_pack_failed");
    const outputFiles = readdirSync(packDirectory);
    if (outputFiles.length !== 1 || !outputFiles[0]?.endsWith(".tgz") || basename(outputFiles[0]) !== outputFiles[0]) fail("packed_artifact_invalid");
    const packedPath = join(packDirectory, outputFiles[0]);

    const tarballBytes = readBoundedRegularFile(
      packedPath,
      TYPESCRIPT_SDK_TARBALL_PARSER_LIMITS.maxCompressedBytes,
      "packed_artifact_invalid",
    );
    const parsed = parseTypeScriptSdkTarball(tarballBytes);
    if (!parsed.ready || !parsed.package_manifest_bytes) fail("packed_artifact_invalid");
    const entriesReady = validateTypeScriptSdkTarballEntries(parsed.entries);
    if (!entriesReady.ready) fail("packed_artifact_invalid");
    let packedManifest: unknown;
    try {
      packedManifest = JSON.parse(parsed.package_manifest_bytes.toString("utf8")) as unknown;
    } catch {
      fail("packed_artifact_invalid");
    }
    if (!inspectTypescriptSdkPublishReadiness(packedManifest).ready) fail("packed_artifact_invalid");
    if (sha256(parsed.package_manifest_bytes) !== sha256(generatedPackageJson)) fail("packed_artifact_invalid");

    const archive = summarizeTypeScriptSdkArchiveEntries(parsed.entries);
    const artifact = buildTypeScriptSdkReviewedArtifact(releasePlan, {
      observed_application_revision: options.reviewedRevision,
      worktree_clean: true,
      generated_package_json_sha256: sha256(generatedPackageJson),
      tarball_sha256: sha256(tarballBytes),
      archive,
      pack_tool: { name: "npm", version: packVersion },
      created_at: new Date(Math.floor(Date.now() / 1000) * 1000).toISOString().replace(".000Z", "Z"),
    });
    verifyCleanRevision(options.sourcePackageDirectory, options.reviewedRevision);
    verifyEmptyOutputDirectory(options.artifactOutputDirectory);
    const reviewedArtifactBytes = Buffer.from(`${JSON.stringify(artifact, null, 2)}\n`, "utf8");
    const persisted = persistTypeScriptSdkStagingOutput(
      options.artifactOutputDirectory,
      tarballBytes,
      reviewedArtifactBytes,
    );
    process.stdout.write(`${JSON.stringify({
      stage: "prepared_not_published",
      tarball_path: persisted.tarball_path,
      tarball_sha256: persisted.tarball_sha256,
      reviewed_artifact_path: persisted.reviewed_artifact_path,
      reviewed_artifact_sha256: persisted.reviewed_artifact_sha256,
      plan_digest: artifact.plan_digest,
      publication_authorized: false,
    }, null, 2)}\n`);
  } finally {
    rmSync(stagingDirectory, { force: true, recursive: true });
    rmSync(packDirectory, { force: true, recursive: true });
  }
}

function main(): void {
  try {
    run(parseArgs(process.argv.slice(2)));
  } catch (error) {
    const code = error instanceof Error && fixedErrors.has(error.message) ? error.message : "invalid_cli_arguments";
    process.stderr.write(`${JSON.stringify({ error: code })}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
