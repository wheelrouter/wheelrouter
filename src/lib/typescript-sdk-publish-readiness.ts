import { types as nodeTypes } from "node:util";

export const TYPESCRIPT_SDK_PACKAGE_NAME = "@wheelrouter/sdk";

export const typescriptSdkPublishIssueCodes = [
  "unsafe_manifest",
  "invalid_package_name",
  "invalid_version",
  "placeholder_version",
  "package_not_public",
  "invalid_module_type",
  "invalid_main_entry",
  "invalid_types_entry",
  "invalid_exports",
  "invalid_files_allowlist",
  "invalid_side_effects",
  "missing_description",
  "missing_license",
  "missing_repository",
  "missing_keywords",
  "unreviewed_manifest_field",
  "invalid_scripts",
] as const;

export type TypescriptSdkPublishIssueCode =
  (typeof typescriptSdkPublishIssueCodes)[number];

export type TypescriptSdkPublishReadiness = {
  issues: TypescriptSdkPublishIssueCode[];
  ready: boolean;
};

type SafeRecord = Record<string, unknown>;

const semverPattern =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const safeTextPattern = /^[^\u0000-\u001f\u007f]+$/;
const reviewedManifestFields = new Set([
  "name",
  "version",
  "private",
  "type",
  "main",
  "types",
  "exports",
  "files",
  "sideEffects",
  "description",
  "license",
  "repository",
  "keywords",
]);

function isProxy(value: object): boolean {
  try {
    return nodeTypes.isProxy(value);
  } catch {
    return true;
  }
}

function readSafeRecord(value: unknown): SafeRecord | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  if (isProxy(value)) {
    return null;
  }

  try {
    const prototype = Reflect.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      return null;
    }

    const ownKeys = Reflect.ownKeys(value);
    if (ownKeys.some((key) => typeof key === "symbol")) {
      return null;
    }

    const descriptors = Object.getOwnPropertyDescriptors(value);
    const record: SafeRecord = Object.create(null) as SafeRecord;
    for (const key of ownKeys) {
      if (typeof key !== "string") {
        return null;
      }
      const descriptor = descriptors[key];
      if (!descriptor?.enumerable || !("value" in descriptor)) {
        return null;
      }
      record[key] = descriptor.value;
    }
    return record;
  } catch {
    return null;
  }
}

function readSafeStringArray(value: unknown): string[] | false | null {
  if (typeof value === "object" && value !== null && isProxy(value)) {
    return null;
  }
  if (!Array.isArray(value)) {
    return false;
  }

  try {
    if (Reflect.getPrototypeOf(value) !== Array.prototype) {
      return null;
    }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const ownKeys = Reflect.ownKeys(value);
    if (ownKeys.some((key) => typeof key === "symbol")) {
      return null;
    }
    for (let index = 0; index < value.length; index += 1) {
      const descriptor = descriptors[String(index)];
      if (!descriptor || !("value" in descriptor)) {
        return null;
      }
      if (typeof descriptor.value !== "string") {
        return null;
      }
    }
    if (
      ownKeys.some(
        (key) => key !== "length" && !/^(0|[1-9]\d*)$/.test(String(key)),
      )
    ) {
      return null;
    }
    return Array.from(
      { length: value.length },
      (_, index) => descriptors[String(index)]?.value as string,
    );
  } catch {
    return null;
  }
}

function isUsefulText(
  value: unknown,
  minimumLength: number,
  maximumLength: number,
): value is string {
  return (
    typeof value === "string" &&
    value.length >= minimumLength &&
    value.length <= maximumLength &&
    safeTextPattern.test(value)
  );
}

function hasValidExports(value: unknown): boolean | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const exportsRecord = readSafeRecord(value);
  if (!exportsRecord) {
    return null;
  }
  if (Reflect.ownKeys(exportsRecord).length !== 1 || !("." in exportsRecord)) {
    return false;
  }
  const rootValue = exportsRecord["."];
  if (
    typeof rootValue !== "object" ||
    rootValue === null ||
    Array.isArray(rootValue)
  ) {
    return false;
  }
  const rootExport = readSafeRecord(rootValue);
  if (!rootExport) {
    return rootExport;
  }
  if (
    Reflect.ownKeys(rootExport).length !== 2 ||
    !("types" in rootExport) ||
    !("import" in rootExport)
  ) {
    return false;
  }
  return (
    rootExport.types === "./dist/index.d.ts" &&
    rootExport.import === "./dist/index.js"
  );
}

function hasValidRepository(value: unknown): boolean | null {
  if (typeof value === "string") {
    return /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+(?:\.git)?$/.test(value);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const repository = readSafeRecord(value);
  if (!repository) {
    return null;
  }
  if (
    Reflect.ownKeys(repository).length !== 2 ||
    !("type" in repository) ||
    !("url" in repository)
  ) {
    return false;
  }
  return (
    repository.type === "git" &&
    typeof repository.url === "string" &&
    /^(?:git\+)?https:\/\/github\.com\/[^/\s]+\/[^/\s]+(?:\.git)?$/.test(
      repository.url,
    )
  );
}

/**
 * Evaluates already-parsed package metadata without filesystem or network I/O.
 * Results contain fixed issue codes only, so rejected manifest values cannot leak.
 */
export function inspectTypescriptSdkPublishReadiness(
  manifest: unknown,
): TypescriptSdkPublishReadiness {
  const record = readSafeRecord(manifest);
  if (!record) {
    return { issues: ["unsafe_manifest"], ready: false };
  }

  const manifestFields = Reflect.ownKeys(record);
  const hasScripts = manifestFields.includes("scripts");
  if (hasScripts) {
    const scripts = readSafeRecord(record.scripts);
    if (!scripts) return { issues: ["unsafe_manifest"], ready: false };
  }
  if (
    manifestFields.some(
      field => field !== "scripts" && !reviewedManifestFields.has(String(field)),
    )
  ) {
    return { issues: ["unreviewed_manifest_field"], ready: false };
  }

  const exportsValid = hasValidExports(record.exports);
  const files = readSafeStringArray(record.files);
  const repositoryValid = hasValidRepository(record.repository);
  const keywords = readSafeStringArray(record.keywords);

  if (
    exportsValid === null ||
    files === null ||
    repositoryValid === null ||
    keywords === null
  ) {
    return { issues: ["unsafe_manifest"], ready: false };
  }

  const issues: TypescriptSdkPublishIssueCode[] = [];
  if (hasScripts) {
    issues.push("invalid_scripts");
  }
  if (record.name !== TYPESCRIPT_SDK_PACKAGE_NAME) {
    issues.push("invalid_package_name");
  }

  if (
    typeof record.version !== "string" ||
    !semverPattern.test(record.version)
  ) {
    issues.push("invalid_version");
  } else if (
    record.version === "0.0.0" ||
    record.version.startsWith("0.0.0-")
  ) {
    issues.push("placeholder_version");
  }

  if (record.private !== false) {
    issues.push("package_not_public");
  }
  if (record.type !== "module") {
    issues.push("invalid_module_type");
  }
  if (record.main !== "./dist/index.js") {
    issues.push("invalid_main_entry");
  }
  if (record.types !== "./dist/index.d.ts") {
    issues.push("invalid_types_entry");
  }
  if (!exportsValid) {
    issues.push("invalid_exports");
  }
  if (
    files === false ||
    files.length !== 2 ||
    !files.includes("dist") ||
    !files.includes("README.md")
  ) {
    issues.push("invalid_files_allowlist");
  }
  if (record.sideEffects !== false) {
    issues.push("invalid_side_effects");
  }
  if (!isUsefulText(record.description, 20, 280)) {
    issues.push("missing_description");
  }
  if (!isUsefulText(record.license, 2, 64)) {
    issues.push("missing_license");
  }
  if (!repositoryValid) {
    issues.push("missing_repository");
  }
  if (
    keywords === false ||
    keywords.length === 0 ||
    keywords.some((keyword) => !isUsefulText(keyword, 2, 64))
  ) {
    issues.push("missing_keywords");
  }

  return { issues, ready: issues.length === 0 };
}
