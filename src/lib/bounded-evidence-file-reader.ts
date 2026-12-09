import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readSync,
} from "node:fs";
import { open } from "node:fs/promises";

export type BoundedEvidenceFileReadHooks = Readonly<{
  afterInitialStat?: (descriptor: number) => void;
}>;

function fail(): never {
  throw new Error("bounded_evidence_file_invalid");
}

function noFollowReadFlags(): number {
  if (typeof constants.O_NOFOLLOW !== "number" || constants.O_NOFOLLOW === 0) {
    return fail();
  }
  return constants.O_RDONLY | constants.O_NOFOLLOW;
}

function isInitialStatValid(
  value: Readonly<{ isFile(): boolean; nlink: number; size: number }>,
  maxBytes: number,
): boolean {
  return value.isFile() && value.nlink === 1 && value.size > 0 && value.size <= maxBytes;
}

function metadataStayedStable(
  before: Readonly<{ dev: number | bigint; ino: number | bigint; size: number; mtimeMs: number; ctimeMs: number }>,
  after: Readonly<{ dev: number | bigint; ino: number | bigint; size: number; mtimeMs: number; ctimeMs: number; nlink: number }>,
  byteLength: number,
  maxBytes: number,
): boolean {
  return before.dev === after.dev &&
    before.ino === after.ino &&
    before.size === after.size &&
    before.mtimeMs === after.mtimeMs &&
    before.ctimeMs === after.ctimeMs &&
    after.nlink === 1 &&
    byteLength === after.size &&
    byteLength <= maxBytes;
}

/**
 * Reads one immutable snapshot from a bounded, single-link regular file.
 * The optional hook exists only so tests can deterministically exercise
 * mutations between the two descriptor metadata checks.
 */
export function readBoundedEvidenceFile(
  path: string,
  maxBytes: number,
  hooks: BoundedEvidenceFileReadHooks = {},
): Buffer {
  if (
    typeof path !== "string" ||
    path.length === 0 ||
    !Number.isSafeInteger(maxBytes) ||
    maxBytes <= 0
  ) {
    return fail();
  }

  let descriptor: number | null = null;
  try {
    descriptor = openSync(path, noFollowReadFlags());
    const before = fstatSync(descriptor);
    if (!isInitialStatValid(before, maxBytes)) {
      return fail();
    }

    hooks.afterInitialStat?.(descriptor);
    const buffer = Buffer.allocUnsafe(maxBytes + 1);
    let byteLength = 0;
    while (byteLength <= maxBytes) {
      const read = readSync(
        descriptor,
        buffer,
        byteLength,
        maxBytes + 1 - byteLength,
        null,
      );
      if (read === 0) break;
      byteLength += read;
    }
    const after = fstatSync(descriptor);
    if (!metadataStayedStable(before, after, byteLength, maxBytes)) {
      return fail();
    }
    return buffer.subarray(0, byteLength);
  } catch {
    return fail();
  } finally {
    if (descriptor !== null) closeSync(descriptor);
  }
}

export async function readBoundedEvidenceFileAsync(
  path: string,
  maxBytes: number,
  hooks: BoundedEvidenceFileReadHooks = {},
): Promise<Buffer> {
  if (
    typeof path !== "string" ||
    path.length === 0 ||
    !Number.isSafeInteger(maxBytes) ||
    maxBytes <= 0
  ) {
    return fail();
  }

  let handle: Awaited<ReturnType<typeof open>> | null = null;
  try {
    handle = await open(path, noFollowReadFlags());
    const before = await handle.stat();
    if (!isInitialStatValid(before, maxBytes)) return fail();

    hooks.afterInitialStat?.(handle.fd);
    const buffer = Buffer.allocUnsafe(maxBytes + 1);
    let byteLength = 0;
    while (byteLength <= maxBytes) {
      const result = await handle.read(
        buffer,
        byteLength,
        maxBytes + 1 - byteLength,
        null,
      );
      if (result.bytesRead === 0) break;
      byteLength += result.bytesRead;
    }
    const after = await handle.stat();
    if (!metadataStayedStable(before, after, byteLength, maxBytes)) return fail();
    return buffer.subarray(0, byteLength);
  } catch {
    return fail();
  } finally {
    await handle?.close().catch(() => undefined);
  }
}
