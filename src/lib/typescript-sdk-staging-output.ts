import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  fchmodSync,
  fstatSync,
  fsyncSync,
  lstatSync,
  openSync,
  readFileSync,
  readdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";

const TARBALL_FILE_NAME = "typescript-sdk-reviewed.tgz";
const REVIEWED_ARTIFACT_FILE_NAME = "typescript-sdk-reviewed-artifact.json";
const MAX_TARBALL_BYTES = 32 * 1024 * 1024;
const MAX_ARTIFACT_BYTES = 1024 * 1024;
const SHA256 = /^[0-9a-f]{64}$/u;

type CreatedFile = Readonly<{ path: string; device: number; inode: number }>;

export type TypeScriptSdkStagingOutput = Readonly<{
  tarball_path: string;
  tarball_sha256: string;
  reviewed_artifact_path: string;
  reviewed_artifact_sha256: string;
}>;

type TypeScriptSdkStagingOutputTestHooks = Readonly<{
  beforeReviewedArtifactWrite?: () => void;
}>;

function fail(): never {
  throw new Error("typescript_sdk_staging_output_invalid");
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function copyBoundedBuffer(value: unknown, maximum: number): Buffer {
  if (!Buffer.isBuffer(value) || value.length === 0 || value.length > maximum) fail();
  return Buffer.from(value);
}

function assertReviewedArtifactBinding(bytes: Buffer, tarballDigest: string): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return fail();
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) fail();
  const artifact = parsed as Record<string, unknown>;
  if (
    artifact.tarball_sha256 !== tarballDigest ||
    typeof artifact.plan_digest !== "string" ||
    !SHA256.test(artifact.plan_digest) ||
    typeof artifact.artifact_digest !== "string" ||
    !SHA256.test(artifact.artifact_digest) ||
    artifact.stage !== "packed_not_published" ||
    artifact.publication_authorized !== false ||
    artifact.completed_reference !== null
  ) {
    fail();
  }
}

function assertDirectoryIdentity(path: string, descriptor: number, device: number, inode: number): void {
  const descriptorStat = fstatSync(descriptor);
  const pathStat = lstatSync(path);
  if (
    !descriptorStat.isDirectory() ||
    !pathStat.isDirectory() ||
    pathStat.isSymbolicLink() ||
    descriptorStat.dev !== device ||
    descriptorStat.ino !== inode ||
    pathStat.dev !== device ||
    pathStat.ino !== inode
  ) {
    fail();
  }
}

function writeExclusiveRegularFile(path: string, bytes: Buffer, created: CreatedFile[]): void {
  let descriptor: number | null = null;
  try {
    descriptor = openSync(
      path,
      constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0),
      0o600,
    );
    const opened = fstatSync(descriptor);
    if (!opened.isFile() || opened.nlink !== 1) fail();
    created.push({ path, device: opened.dev, inode: opened.ino });
    fchmodSync(descriptor, 0o600);
    writeFileSync(descriptor, bytes);
    fsyncSync(descriptor);
    const written = fstatSync(descriptor);
    if (
      !written.isFile() ||
      written.nlink !== 1 ||
      written.dev !== opened.dev ||
      written.ino !== opened.ino ||
      written.size !== bytes.length ||
      (written.mode & 0o777) !== 0o600
    ) {
      fail();
    }
  } catch {
    return fail();
  } finally {
    if (descriptor !== null) closeSync(descriptor);
  }
}

function assertOwnedFileBytes(item: CreatedFile, expected: Buffer): void {
  let descriptor: number | null = null;
  try {
    const pathStat = lstatSync(item.path);
    if (
      !pathStat.isFile() ||
      pathStat.isSymbolicLink() ||
      pathStat.nlink !== 1 ||
      pathStat.dev !== item.device ||
      pathStat.ino !== item.inode ||
      pathStat.size !== expected.length ||
      (pathStat.mode & 0o777) !== 0o600
    ) {
      fail();
    }
    descriptor = openSync(item.path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    const opened = fstatSync(descriptor);
    if (opened.dev !== item.device || opened.ino !== item.inode || !readFileSync(descriptor).equals(expected)) fail();
  } catch {
    return fail();
  } finally {
    if (descriptor !== null) closeSync(descriptor);
  }
}

function removeOwnedPartials(created: readonly CreatedFile[]): void {
  for (const item of [...created].reverse()) {
    try {
      const stat = lstatSync(item.path);
      if (stat.isFile() && !stat.isSymbolicLink() && stat.dev === item.device && stat.ino === item.inode) {
        unlinkSync(item.path);
      }
    } catch {
      // Cleanup is best effort and never removes a path whose identity changed.
    }
  }
}

/**
 * Persists an already-reviewed tarball and its unchanged reviewed-artifact bytes.
 * The optional hook exists only to exercise concurrent second-write failure cleanup.
 */
export function persistTypeScriptSdkStagingOutput(
  outputDirectory: string,
  tarballInput: Buffer,
  reviewedArtifactInput: Buffer,
  testHooks: TypeScriptSdkStagingOutputTestHooks = {},
): TypeScriptSdkStagingOutput {
  if (typeof outputDirectory !== "string" || outputDirectory.length === 0) fail();
  const tarball = copyBoundedBuffer(tarballInput, MAX_TARBALL_BYTES);
  const reviewedArtifact = copyBoundedBuffer(reviewedArtifactInput, MAX_ARTIFACT_BYTES);
  const tarballDigest = sha256(tarball);
  const artifactDigest = sha256(reviewedArtifact);
  assertReviewedArtifactBinding(reviewedArtifact, tarballDigest);

  const outputRoot = resolve(outputDirectory);
  const tarballPath = join(outputRoot, TARBALL_FILE_NAME);
  const reviewedArtifactPath = join(outputRoot, REVIEWED_ARTIFACT_FILE_NAME);
  let directoryDescriptor: number | null = null;
  const created: CreatedFile[] = [];

  try {
    const pathStat = lstatSync(outputRoot);
    if (!pathStat.isDirectory() || pathStat.isSymbolicLink()) fail();
    directoryDescriptor = openSync(
      outputRoot,
      constants.O_RDONLY | (constants.O_DIRECTORY ?? 0) | (constants.O_NOFOLLOW ?? 0),
    );
    const directoryStat = fstatSync(directoryDescriptor);
    if (!directoryStat.isDirectory() || directoryStat.dev !== pathStat.dev || directoryStat.ino !== pathStat.ino) fail();
    if (readdirSync(outputRoot).length !== 0) fail();

    assertDirectoryIdentity(outputRoot, directoryDescriptor, directoryStat.dev, directoryStat.ino);
    writeExclusiveRegularFile(tarballPath, tarball, created);
    testHooks.beforeReviewedArtifactWrite?.();
    assertDirectoryIdentity(outputRoot, directoryDescriptor, directoryStat.dev, directoryStat.ino);
    writeExclusiveRegularFile(reviewedArtifactPath, reviewedArtifact, created);
    fsyncSync(directoryDescriptor);

    if (
      readdirSync(outputRoot).sort().join("\0") !==
      [REVIEWED_ARTIFACT_FILE_NAME, TARBALL_FILE_NAME].sort().join("\0")
    ) {
      fail();
    }
    assertOwnedFileBytes(created[0]!, tarball);
    assertOwnedFileBytes(created[1]!, reviewedArtifact);
    return Object.freeze({
      tarball_path: tarballPath,
      tarball_sha256: tarballDigest,
      reviewed_artifact_path: reviewedArtifactPath,
      reviewed_artifact_sha256: artifactDigest,
    });
  } catch {
    removeOwnedPartials(created);
    if (directoryDescriptor !== null) {
      try {
        fsyncSync(directoryDescriptor);
      } catch {
        // Preserve the fixed public failure while still attempting durable cleanup.
      }
    }
    return fail();
  } finally {
    if (directoryDescriptor !== null) closeSync(directoryDescriptor);
  }
}
