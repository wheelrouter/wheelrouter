import { types as nodeTypes } from "node:util";

import {
  validateTypeScriptSdkReleasePlan,
  type TypeScriptSdkReleasePlan,
} from "./typescript-sdk-release-plan";

type SafeRecord = Record<string, unknown>;

function fail(): never {
  throw new Error("typescript_sdk_staging_manifest_invalid");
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

function exactStringArray(value: unknown, expected: readonly string[]): readonly string[] {
  if (!Array.isArray(value) || nodeTypes.isProxy(value) || Reflect.getPrototypeOf(value) !== Array.prototype) fail();
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const keys = Reflect.ownKeys(value);
  if (keys.length !== value.length + 1 || keys.some(key => typeof key !== "string" || (key !== "length" && !/^(0|[1-9]\d*)$/.test(key)))) fail();
  const copy = Array.from({ length: value.length }, (_, index) => {
    const descriptor = descriptors[String(index)];
    if (!descriptor?.enumerable || !("value" in descriptor) || typeof descriptor.value !== "string") fail();
    return descriptor.value;
  });
  if (copy.length !== expected.length || copy.some((item, index) => item !== expected[index])) fail();
  return Object.freeze(copy);
}

export function buildTypeScriptSdkStagingManifest(sourceInput: unknown, releaseInput: unknown) {
  const source = record(sourceInput, [
    "name", "version", "private", "type", "main", "types", "exports", "files",
    "sideEffects", "scripts",
  ]);
  const exportsRecord = record(source.exports, ["."]);
  const rootExport = record(exportsRecord["."], ["types", "import"]);
  const scripts = record(source.scripts, ["build"]);
  if (
    source.name !== "@wheelrouter/sdk" || source.version !== "0.0.0" || source.private !== true ||
    source.type !== "module" || source.main !== "./dist/index.js" || source.types !== "./dist/index.d.ts" ||
    source.sideEffects !== false || rootExport.types !== "./dist/index.d.ts" || rootExport.import !== "./dist/index.js" ||
    scripts.build !== "tsc -p tsconfig.build.json"
  ) fail();
  exactStringArray(source.files, ["dist", "README.md"]);
  const release: TypeScriptSdkReleasePlan = validateTypeScriptSdkReleasePlan(releaseInput);

  return Object.freeze({
    name: "@wheelrouter/sdk" as const,
    version: release.version,
    private: false as const,
    type: "module" as const,
    main: "./dist/index.js" as const,
    types: "./dist/index.d.ts" as const,
    exports: Object.freeze({ ".": Object.freeze({ types: "./dist/index.d.ts", import: "./dist/index.js" }) }),
    files: Object.freeze(["dist", "README.md"]),
    sideEffects: false as const,
    description: release.metadata.description,
    license: release.metadata.license,
    repository: release.metadata.repository,
    keywords: Object.freeze([...release.metadata.keywords]),
  });
}
