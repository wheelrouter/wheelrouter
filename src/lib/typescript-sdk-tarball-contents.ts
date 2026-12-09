export const TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES = Object.freeze({
  contentsInvalid: Object.freeze({
    code: "typescript_sdk_tarball_contents_invalid",
    message: "TypeScript SDK tarball contents must be an ordinary string array.",
  }),
  pathInvalid: Object.freeze({
    code: "typescript_sdk_tarball_path_invalid",
    message: "TypeScript SDK tarball contains a path outside the approved package layout.",
  }),
  pathDuplicate: Object.freeze({
    code: "typescript_sdk_tarball_path_duplicate",
    message: "TypeScript SDK tarball paths must be unique.",
  }),
  requiredFileMissing: Object.freeze({
    code: "typescript_sdk_tarball_required_file_missing",
    message: "TypeScript SDK tarball is missing a required package file.",
  }),
  declarationMissing: Object.freeze({
    code: "typescript_sdk_tarball_declaration_missing",
    message: "Every TypeScript SDK JavaScript file must have a declaration file.",
  }),
} as const);

export type TypeScriptSdkTarballContentIssue =
  (typeof TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES)[keyof typeof TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES];

export type TypeScriptSdkTarballContentsResult = Readonly<{
  ready: boolean;
  issues: readonly TypeScriptSdkTarballContentIssue[];
}>;

const REQUIRED_PATHS = Object.freeze([
  "package/package.json",
  "package/README.md",
  "package/dist/index.js",
  "package/dist/index.d.ts",
] as const);

const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f-\u009f]/u;
const APPROVED_DIST_FILE_PATTERN = /\.(?:js|js\.map|d\.ts|d\.ts\.map)$/u;

function result(
  issues: readonly TypeScriptSdkTarballContentIssue[],
): TypeScriptSdkTarballContentsResult {
  return Object.freeze({ ready: issues.length === 0, issues: Object.freeze([...issues]) });
}

function ordinaryStringArray(input: unknown): readonly string[] | null {
  try {
    if (!Array.isArray(input) || Object.getPrototypeOf(input) !== Array.prototype) {
      return null;
    }

    const descriptors = Object.getOwnPropertyDescriptors(input);
    const lengthDescriptor = Object.getOwnPropertyDescriptor(input, "length");
    if (
      !lengthDescriptor ||
      !("value" in lengthDescriptor) ||
      typeof lengthDescriptor.value !== "number"
    ) {
      return null;
    }

    const entryNames = Reflect.ownKeys(descriptors).filter(name => name !== "length");
    if (
      entryNames.some(name => typeof name !== "string") ||
      entryNames.length !== lengthDescriptor.value
    ) {
      return null;
    }

    const values: string[] = [];
    for (let index = 0; index < entryNames.length; index += 1) {
      const name = entryNames[index];
      if (name !== String(index)) {
        return null;
      }
      const descriptor = descriptors[name];
      if (!descriptor || !("value" in descriptor) || typeof descriptor.value !== "string") {
        return null;
      }
      values.push(descriptor.value);
    }

    return values;
  } catch {
    return null;
  }
}

function isApprovedPath(path: string): boolean {
  if (
    path.startsWith("/") ||
    path.includes("\\") ||
    CONTROL_CHARACTER_PATTERN.test(path)
  ) {
    return false;
  }

  const segments = path.split("/");
  if (segments.some(segment => segment === "" || segment === "." || segment === "..")) {
    return false;
  }
  if (segments[0] !== "package") {
    return false;
  }

  const packagePath = segments.slice(1).join("/");
  if (packagePath === "package.json" || packagePath === "README.md") {
    return true;
  }

  return packagePath.startsWith("dist/") && APPROVED_DIST_FILE_PATTERN.test(packagePath);
}

export function validateTypeScriptSdkTarballContents(
  input: unknown,
): TypeScriptSdkTarballContentsResult {
  const paths = ordinaryStringArray(input);
  if (!paths) {
    return result([TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES.contentsInvalid]);
  }

  const issues = new Set<TypeScriptSdkTarballContentIssue>();
  const uniquePaths = new Set<string>();

  for (const path of paths) {
    if (!isApprovedPath(path)) {
      issues.add(TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES.pathInvalid);
    }
    if (uniquePaths.has(path)) {
      issues.add(TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES.pathDuplicate);
    }
    uniquePaths.add(path);
  }

  if (REQUIRED_PATHS.some(path => !uniquePaths.has(path))) {
    issues.add(TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES.requiredFileMissing);
  }

  for (const path of uniquePaths) {
    if (
      path.startsWith("package/dist/") &&
      path.endsWith(".js") &&
      !uniquePaths.has(`${path.slice(0, -3)}.d.ts`)
    ) {
      issues.add(TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES.declarationMissing);
      break;
    }
  }

  return result([...issues]);
}
