import { types as nodeTypes } from "node:util";

type SafeRecord = Record<string, unknown>;
const SHA256 = /^[0-9a-f]{64}$/;
const CONTROL = /[\u0000-\u001f\u007f]/u;

function fail(): never {
  throw new Error("typescript_sdk_publish_snapshot_invalid");
}

function record(value: unknown, keys: readonly string[]): SafeRecord {
  if (!value || typeof value !== "object" || Array.isArray(value) || nodeTypes.isProxy(value)) fail();
  try {
    const prototype = Reflect.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) fail();
    const ownKeys = Reflect.ownKeys(value);
    if (ownKeys.some(key => typeof key !== "string") || ownKeys.length !== keys.length || ownKeys.some(key => !keys.includes(String(key)))) fail();
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const copy: SafeRecord = Object.create(null) as SafeRecord;
    for (const key of ownKeys) {
      if (typeof key !== "string") fail();
      const descriptor = descriptors[key];
      if (!descriptor?.enumerable || !("value" in descriptor)) fail();
      copy[key] = descriptor.value;
    }
    return copy;
  } catch {
    return fail();
  }
}

function identity(value: unknown) {
  const item = record(value, ["path", "device", "inode", "size_bytes", "file_type", "symbolic_link", "sha256"]);
  if (typeof item.path !== "string" || !item.path.startsWith("/") || item.path.includes("\\") || CONTROL.test(item.path)) fail();
  for (const field of ["device", "inode", "size_bytes"] as const) {
    if (!Number.isSafeInteger(item[field]) || (item[field] as number) <= 0) fail();
  }
  if (item.file_type !== "regular" || item.symbolic_link !== false || typeof item.sha256 !== "string" || !SHA256.test(item.sha256)) fail();
  return item as Readonly<{ path: string; device: number; inode: number; size_bytes: number; file_type: "regular"; symbolic_link: false; sha256: string }>;
}

/** Validates metadata captured by the filesystem snapshot adapter; performs no I/O. */
export function createTypeScriptSdkPublishImmutableSnapshotPlan(input: unknown) {
  const root = record(input, ["reviewed_source", "copied_artifact"]);
  const source = identity(root.reviewed_source);
  const snapshot = identity(root.copied_artifact);
  if (source.path === snapshot.path || source.sha256 !== snapshot.sha256 || source.size_bytes !== snapshot.size_bytes) fail();
  if (source.device === snapshot.device && source.inode === snapshot.inode) fail();
  return Object.freeze({ snapshot_path: snapshot.path, sha256: snapshot.sha256, size_bytes: snapshot.size_bytes });
}
