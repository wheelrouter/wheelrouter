export const TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_VALUE =
  "publish-approved-typescript-sdk" as const;

export const TYPESCRIPT_SDK_PUBLISH_PACKAGE = "@wheelrouter/sdk" as const;
export const TYPESCRIPT_SDK_PUBLISH_REGISTRY = "https://registry.npmjs.org/" as const;

export const TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS = Object.freeze({
  authorizationRequired: Object.freeze({
    code: "typescript_sdk_publish_authorization_required",
    message: "TypeScript SDK publishing requires explicit authorization.",
  }),
  packageInvalid: Object.freeze({
    code: "typescript_sdk_publish_package_invalid",
    message: "TypeScript SDK publishing requires the approved package name.",
  }),
  packageMismatch: Object.freeze({
    code: "typescript_sdk_publish_package_mismatch",
    message: "TypeScript SDK publishing requires the expected and actual package names to match.",
  }),
  versionInvalid: Object.freeze({
    code: "typescript_sdk_publish_version_invalid",
    message: "TypeScript SDK publishing requires a valid non-placeholder semantic version.",
  }),
  versionMismatch: Object.freeze({
    code: "typescript_sdk_publish_version_mismatch",
    message: "TypeScript SDK publishing requires the expected and actual versions to match.",
  }),
  registryInvalid: Object.freeze({
    code: "typescript_sdk_publish_registry_invalid",
    message: "TypeScript SDK publishing requires the approved registry.",
  }),
  distTagInvalid: Object.freeze({
    code: "typescript_sdk_publish_dist_tag_invalid",
    message: "TypeScript SDK publishing requires an explicit npm-safe distribution tag.",
  }),
  sha256Invalid: Object.freeze({
    code: "typescript_sdk_publish_sha256_invalid",
    message: "TypeScript SDK publishing requires valid lowercase SHA-256 digests.",
  }),
  sha256Mismatch: Object.freeze({
    code: "typescript_sdk_publish_sha256_mismatch",
    message: "TypeScript SDK publishing requires the expected and actual SHA-256 digests to match.",
  }),
} as const);

export type TypeScriptSdkPublishAuthorizationInput = Readonly<{
  authorization: string | null | undefined;
  actualPackage: string | null | undefined;
  actualVersion: string | null | undefined;
  expectedPackage: string | null | undefined;
  expectedVersion: string | null | undefined;
  registry: string | null | undefined;
  distTag: string | null | undefined;
  actualSha256: string | null | undefined;
  expectedSha256: string | null | undefined;
}>;

export type TypeScriptSdkPublishAuthorizationBlocker =
  (typeof TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS)[keyof typeof TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS];

export type TypeScriptSdkPublishAuthorizationResult = Readonly<{
  allowed: boolean;
  blocker: TypeScriptSdkPublishAuthorizationBlocker | null;
}>;

const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const NPM_SAFE_DIST_TAG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,213}$/;
const LOWERCASE_SHA256_PATTERN = /^[0-9a-f]{64}$/;

function blocked(
  blocker: TypeScriptSdkPublishAuthorizationBlocker,
): TypeScriptSdkPublishAuthorizationResult {
  return Object.freeze({ allowed: false, blocker });
}

export function evaluateTypeScriptSdkPublishAuthorization(
  input: TypeScriptSdkPublishAuthorizationInput,
): TypeScriptSdkPublishAuthorizationResult {
  if (input.authorization !== TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_VALUE) {
    return blocked(TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.authorizationRequired);
  }

  if (input.actualPackage !== input.expectedPackage) {
    return blocked(TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.packageMismatch);
  }

  if (
    input.actualPackage !== TYPESCRIPT_SDK_PUBLISH_PACKAGE ||
    input.expectedPackage !== TYPESCRIPT_SDK_PUBLISH_PACKAGE
  ) {
    return blocked(TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.packageInvalid);
  }

  if (
    !input.actualVersion ||
    !input.expectedVersion ||
    input.actualVersion === "0.0.0" ||
    input.expectedVersion === "0.0.0" ||
    !SEMVER_PATTERN.test(input.actualVersion) ||
    !SEMVER_PATTERN.test(input.expectedVersion)
  ) {
    return blocked(TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.versionInvalid);
  }

  if (input.actualVersion !== input.expectedVersion) {
    return blocked(TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.versionMismatch);
  }

  if (input.registry !== TYPESCRIPT_SDK_PUBLISH_REGISTRY) {
    return blocked(TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.registryInvalid);
  }

  if (
    !input.distTag ||
    !NPM_SAFE_DIST_TAG_PATTERN.test(input.distTag) ||
    SEMVER_PATTERN.test(input.distTag)
  ) {
    return blocked(TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.distTagInvalid);
  }

  if (
    !input.actualSha256 ||
    !input.expectedSha256 ||
    !LOWERCASE_SHA256_PATTERN.test(input.actualSha256) ||
    !LOWERCASE_SHA256_PATTERN.test(input.expectedSha256)
  ) {
    return blocked(TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.sha256Invalid);
  }

  if (input.actualSha256 !== input.expectedSha256) {
    return blocked(TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.sha256Mismatch);
  }

  return Object.freeze({ allowed: true, blocker: null });
}
