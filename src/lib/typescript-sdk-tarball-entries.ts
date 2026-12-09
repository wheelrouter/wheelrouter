import { posix } from "node:path";
import { types as nodeTypes } from "node:util";

export const TYPESCRIPT_SDK_TARBALL_ENTRY_LIMITS = Object.freeze({
  maxEntryCount: 256,
  maxFileSizeBytes: 8 * 1024 * 1024,
  maxTotalSizeBytes: 32 * 1024 * 1024,
});

export const TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES = Object.freeze({
  entriesInvalid: Object.freeze({ code: "typescript_sdk_tarball_entries_invalid", message: "TypeScript SDK archive entries are invalid." }),
  pathInvalid: Object.freeze({ code: "typescript_sdk_tarball_entry_path_invalid", message: "TypeScript SDK archive contains a path outside the approved layout." }),
  pathDuplicate: Object.freeze({ code: "typescript_sdk_tarball_entry_path_duplicate", message: "TypeScript SDK archive paths must be unique." }),
  requiredFileMissing: Object.freeze({ code: "typescript_sdk_tarball_entry_required_file_missing", message: "TypeScript SDK archive is missing a required file." }),
  runtimeDeclarationPairMissing: Object.freeze({ code: "typescript_sdk_tarball_entry_runtime_declaration_pair_missing", message: "TypeScript SDK runtime and declaration files must be paired." }),
  entryTypeInvalid: Object.freeze({ code: "typescript_sdk_tarball_entry_type_invalid", message: "TypeScript SDK archive may contain regular files only." }),
  linkTargetInvalid: Object.freeze({ code: "typescript_sdk_tarball_entry_link_target_invalid", message: "TypeScript SDK archive entries may not contain link targets." }),
  sizeInvalid: Object.freeze({ code: "typescript_sdk_tarball_entry_size_invalid", message: "TypeScript SDK archive entry size is invalid." }),
  entryCountExceeded: Object.freeze({ code: "typescript_sdk_tarball_entry_count_exceeded", message: "TypeScript SDK archive has too many entries." }),
  fileSizeExceeded: Object.freeze({ code: "typescript_sdk_tarball_entry_file_size_exceeded", message: "TypeScript SDK archive contains an oversized file." }),
  totalSizeExceeded: Object.freeze({ code: "typescript_sdk_tarball_entry_total_size_exceeded", message: "TypeScript SDK archive uncompressed size is too large." }),
} as const);

type Issue = (typeof TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES)[keyof typeof TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES];
type Entry = Readonly<{ path: string; type: string; size: unknown; link_target: string | null }>;
type SafeRecord = Record<string, unknown>;

const REQUIRED = ["package/package.json", "package/README.md", "package/dist/index.js", "package/dist/index.d.ts"] as const;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/u;
const DIST = /\.(?:js|js\.map|d\.ts|d\.ts\.map)$/u;

function output(issues: Iterable<Issue>) {
  const values = Object.freeze([...issues]);
  return Object.freeze({ ready: values.length === 0, issues: values });
}

function safeRecord(value: unknown, expected: readonly string[]): SafeRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value) || nodeTypes.isProxy(value)) return null;
  try {
    const proto = Reflect.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;
    const keys = Reflect.ownKeys(value);
    if (keys.some(key => typeof key !== "string") || keys.length !== expected.length || keys.some(key => !expected.includes(String(key)))) return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const copy: SafeRecord = Object.create(null) as SafeRecord;
    for (const key of keys) {
      if (typeof key !== "string") return null;
      const descriptor = descriptors[key];
      if (!descriptor?.enumerable || !("value" in descriptor)) return null;
      copy[key] = descriptor.value;
    }
    return copy;
  } catch {
    return null;
  }
}

function safeEntries(value: unknown): readonly Entry[] | null {
  if (!Array.isArray(value) || nodeTypes.isProxy(value)) return null;
  try {
    if (Reflect.getPrototypeOf(value) !== Array.prototype) return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const keys = Reflect.ownKeys(value);
    if (keys.some(key => typeof key !== "string") || keys.some(key => key !== "length" && !/^(0|[1-9]\d*)$/.test(String(key)))) return null;
    if (keys.length !== value.length + 1) return null;
    const entries: Entry[] = [];
    for (let index = 0; index < value.length; index += 1) {
      const descriptor = descriptors[String(index)];
      if (!descriptor?.enumerable || !("value" in descriptor)) return null;
      const record = safeRecord(descriptor.value, ["path", "type", "size", "link_target"]);
      if (!record || typeof record.path !== "string" || typeof record.type !== "string" || (record.link_target !== null && typeof record.link_target !== "string")) return null;
      entries.push(record as Entry);
    }
    return entries;
  } catch {
    return null;
  }
}

function approved(path: string): boolean {
  if (path.startsWith("/") || path.includes("\\") || CONTROL.test(path)) return false;
  const segments = path.split("/");
  if (segments.some(segment => !segment || segment === "." || segment === "..")) return false;
  if (path === "package/package.json" || path === "package/README.md") return true;
  return path.startsWith("package/dist/") && DIST.test(path);
}

export function validateTypeScriptSdkTarballEntries(input: unknown) {
  const entries = safeEntries(input);
  if (!entries) return output([TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.entriesInvalid]);
  const issues = new Set<Issue>();
  if (entries.length > TYPESCRIPT_SDK_TARBALL_ENTRY_LIMITS.maxEntryCount) issues.add(TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.entryCountExceeded);
  const paths = new Set<string>();
  let total = 0;
  for (const entry of entries) {
    const normalized = posix.normalize(entry.path);
    if (!approved(entry.path)) issues.add(TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.pathInvalid);
    if (paths.has(normalized)) issues.add(TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.pathDuplicate);
    paths.add(normalized);
    if (entry.type !== "file") issues.add(TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.entryTypeInvalid);
    if (entry.link_target !== null) issues.add(TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.linkTargetInvalid);
    if (typeof entry.size !== "number" || !Number.isSafeInteger(entry.size) || entry.size < 0) {
      issues.add(TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.sizeInvalid);
    } else {
      total += entry.size;
      if (entry.size > TYPESCRIPT_SDK_TARBALL_ENTRY_LIMITS.maxFileSizeBytes) issues.add(TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.fileSizeExceeded);
    }
  }
  if (total > TYPESCRIPT_SDK_TARBALL_ENTRY_LIMITS.maxTotalSizeBytes) issues.add(TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.totalSizeExceeded);
  if (REQUIRED.some(path => !paths.has(path))) issues.add(TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.requiredFileMissing);
  for (const path of paths) {
    if (path.startsWith("package/dist/") && path.endsWith(".js") && !paths.has(`${path.slice(0, -3)}.d.ts`)) issues.add(TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.runtimeDeclarationPairMissing);
    if (path.startsWith("package/dist/") && path.endsWith(".d.ts") && !paths.has(`${path.slice(0, -5)}.js`)) issues.add(TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.runtimeDeclarationPairMissing);
  }
  return output(issues);
}
