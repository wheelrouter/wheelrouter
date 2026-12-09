import { createHash } from "node:crypto";
import { types as nodeTypes } from "node:util";

import { validateTypeScriptSdkTarballEntries } from "./typescript-sdk-tarball-entries";

type SafeEntry = Readonly<{
  path: string;
  type: "file";
  size: number;
  link_target: null;
}>;

export type TypeScriptSdkArchiveSummary = Readonly<{
  entry_count: number;
  total_size_bytes: number;
  entries_digest: string;
}>;

function fail(): never {
  throw new Error("typescript_sdk_archive_summary_invalid");
}

function safeEntries(input: unknown): readonly SafeEntry[] {
  if (!Array.isArray(input) || nodeTypes.isProxy(input) || Reflect.getPrototypeOf(input) !== Array.prototype) fail();
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const keys = Reflect.ownKeys(input);
  if (
    keys.length !== input.length + 1 ||
    keys.some(key => typeof key !== "string" || (key !== "length" && !/^(0|[1-9]\d*)$/.test(key)))
  ) fail();
  return Object.freeze(Array.from({ length: input.length }, (_, index) => {
    const descriptor = descriptors[String(index)];
    if (!descriptor?.enumerable || !("value" in descriptor)) fail();
    const value = descriptor.value;
    if (!value || typeof value !== "object" || Array.isArray(value) || nodeTypes.isProxy(value)) fail();
    const ownKeys = Reflect.ownKeys(value);
    if (
      Reflect.getPrototypeOf(value) !== Object.prototype ||
      ownKeys.length !== 4 ||
      ownKeys.some(key => typeof key !== "string" || !["path", "type", "size", "link_target"].includes(key))
    ) fail();
    const entryDescriptors = Object.getOwnPropertyDescriptors(value);
    const entry: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const key of ownKeys) {
      if (typeof key !== "string") fail();
      const property = entryDescriptors[key];
      if (!property?.enumerable || !("value" in property)) fail();
      entry[key] = property.value;
    }
    if (
      typeof entry.path !== "string" ||
      entry.type !== "file" ||
      !Number.isSafeInteger(entry.size) ||
      Number(entry.size) < 0 ||
      entry.link_target !== null
    ) fail();
    return Object.freeze({
      path: entry.path,
      type: "file" as const,
      size: Number(entry.size),
      link_target: null,
    });
  }));
}

export function summarizeTypeScriptSdkArchiveEntries(input: unknown): TypeScriptSdkArchiveSummary {
  if (!validateTypeScriptSdkTarballEntries(input).ready) fail();
  const entries = [...safeEntries(input)].sort((left, right) =>
    Buffer.compare(Buffer.from(left.path, "utf8"), Buffer.from(right.path, "utf8"))
  );
  const canonical = entries.map(entry => [entry.path, entry.type, entry.size, entry.link_target] as const);
  return Object.freeze({
    entry_count: entries.length,
    total_size_bytes: entries.reduce((total, entry) => total + entry.size, 0),
    entries_digest: createHash("sha256")
      .update("wheelrouter:typescript-sdk-archive-entries:v1\0", "utf8")
      .update(JSON.stringify(canonical), "utf8")
      .digest("hex"),
  });
}
