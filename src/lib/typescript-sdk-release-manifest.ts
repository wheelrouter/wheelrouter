import { createHash } from "node:crypto";
import { types as nodeTypes } from "node:util";

const PACKAGE = "@wheelrouter/sdk";
const REGISTRY = "https://registry.npmjs.org/";
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const SHA1 = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const DIST_TAG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,213}$/;
const ALIAS = /^[a-z0-9][a-z0-9._:-]{2,127}$/;
const KEYWORD = /^[a-z0-9][a-z0-9-]{1,63}$/;
const UTC_SECONDS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const REPOSITORY = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

type SafeRecord = Record<string, unknown>;

export type TypeScriptSdkReleaseManifest = Readonly<{
  package: "@wheelrouter/sdk";
  version: string;
  private: false;
  reviewed_application_revision: string;
  tarball_sha256: string;
  registry: "https://registry.npmjs.org/";
  dist_tag: string;
  metadata: Readonly<{
    description: string;
    license: string;
    repository: string;
    keywords: readonly string[];
  }>;
  metadata_approval: Readonly<{
    status: "approved";
    reviewer_alias: string;
    reference_alias: string;
  }>;
  registry_attestations: Readonly<{
    ownership: Readonly<{
      status: "attested";
      reviewer_alias: string;
      reference_alias: string;
    }>;
    two_factor_authentication: Readonly<{
      status: "attested";
      mode: "automation";
      reviewer_alias: string;
      reference_alias: string;
    }>;
    provenance: Readonly<{
      status: "attested";
      provider: "npm";
      reviewer_alias: string;
      reference_alias: string;
    }>;
  }>;
  release_owner: string;
  rollback_owner: string;
  approval_window: Readonly<{ starts_at: string; ends_at: string }>;
  prepared_at: string;
  manifest_digest: string;
  stage: "prepared_not_published";
  registry_verified: false;
  ownership_verified: false;
  two_factor_verified: false;
  provenance_verified: false;
  publication_authorized: false;
  completed_reference: null;
}>;

function fail(): never {
  throw new Error("typescript_sdk_release_manifest_invalid");
}

function record(value: unknown, keys: readonly string[]): SafeRecord {
  if (!value || typeof value !== "object" || Array.isArray(value) || nodeTypes.isProxy(value)) fail();
  try {
    const prototype = Reflect.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) fail();
    const ownKeys = Reflect.ownKeys(value);
    if (ownKeys.some((key) => typeof key !== "string")) fail();
    const names = ownKeys as string[];
    if (names.length !== keys.length || names.some((key) => !keys.includes(key))) fail();
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const result: SafeRecord = Object.create(null) as SafeRecord;
    for (const key of names) {
      const descriptor = descriptors[key];
      if (!descriptor?.enumerable || !("value" in descriptor)) fail();
      result[key] = descriptor.value;
    }
    return result;
  } catch {
    return fail();
  }
}

function stringValue(value: unknown, pattern: RegExp, min = 1, max = 280): string {
  if (typeof value !== "string" || value.length < min || value.length > max || !pattern.test(value)) fail();
  return value;
}

function alias(value: unknown): string {
  return stringValue(value, ALIAS, 3, 128);
}

function approval<const Status extends "approved" | "attested">(
  value: unknown,
  expectedStatus: Status,
) {
  const item = record(value, ["status", "reviewer_alias", "reference_alias"]);
  if (item.status !== expectedStatus) fail();
  return Object.freeze({
    status: expectedStatus,
    reviewer_alias: alias(item.reviewer_alias),
    reference_alias: alias(item.reference_alias),
  });
}

function keywords(value: unknown): readonly string[] {
  if (!Array.isArray(value) || nodeTypes.isProxy(value) || Reflect.getPrototypeOf(value) !== Array.prototype) fail();
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const ownKeys = Reflect.ownKeys(value);
  if (ownKeys.some((key) => typeof key !== "string") || ownKeys.some((key) => key !== "length" && !/^(0|[1-9]\d*)$/.test(String(key)))) fail();
  if (value.length < 1 || value.length > 20) fail();
  const result = Array.from({ length: value.length }, (_, index) => {
    const descriptor = descriptors[String(index)];
    if (!descriptor?.enumerable || !("value" in descriptor)) fail();
    return stringValue(descriptor.value, KEYWORD, 2, 64);
  });
  if (new Set(result).size !== result.length) fail();
  return Object.freeze(result);
}

function utc(value: unknown): string {
  const text = stringValue(value, UTC_SECONDS, 20, 20);
  const millis = Date.parse(text);
  if (!Number.isFinite(millis) || new Date(millis).toISOString().replace(".000Z", "Z") !== text) fail();
  return text;
}

/**
 * Builds an offline release-planning artifact only. Registry claims are copied
 * as unverified review inputs and can never authorize or prove publication.
 */
export function buildTypeScriptSdkReleaseManifest(input: unknown): TypeScriptSdkReleaseManifest {
  const root = record(input, [
    "package", "version", "private", "reviewed_application_revision", "tarball_sha256",
    "registry", "dist_tag", "metadata", "metadata_approval", "registry_attestations",
    "release_owner", "rollback_owner", "approval_window", "prepared_at",
  ]);

  if (root.package !== PACKAGE || root.private !== false) fail();
  const version = stringValue(root.version, SEMVER, 5, 128);
  if (version === "0.0.0" || version.startsWith("0.0.0-")) fail();
  if (root.registry !== REGISTRY) fail();
  const distTag = stringValue(root.dist_tag, DIST_TAG, 1, 214);
  if (SEMVER.test(distTag)) fail();

  const metadata = record(root.metadata, ["description", "license", "repository", "keywords"]);
  const description = stringValue(metadata.description, /^[^\u0000-\u001f\u007f]+$/, 20, 280);
  if (/^(?:todo|tbd)$/i.test(description)) fail();
  const license = stringValue(metadata.license, /^[A-Za-z0-9-.+ ]+$/, 2, 64);
  if (/^(?:unlicensed|see license in license)$/i.test(license)) fail();
  const repository = stringValue(metadata.repository, REPOSITORY, 20, 240);
  const metadataApproval = approval(root.metadata_approval, "approved");

  const attestations = record(root.registry_attestations, ["ownership", "two_factor_authentication", "provenance"]);
  const ownership = approval(attestations.ownership, "attested");
  const twoFactorRaw = record(attestations.two_factor_authentication, ["status", "mode", "reviewer_alias", "reference_alias"]);
  if (twoFactorRaw.status !== "attested" || twoFactorRaw.mode !== "automation") fail();
  const twoFactor = Object.freeze({
    status: "attested" as const,
    mode: "automation" as const,
    reviewer_alias: alias(twoFactorRaw.reviewer_alias),
    reference_alias: alias(twoFactorRaw.reference_alias),
  });
  const provenanceRaw = record(attestations.provenance, ["status", "provider", "reviewer_alias", "reference_alias"]);
  if (provenanceRaw.status !== "attested" || provenanceRaw.provider !== "npm") fail();
  const provenance = Object.freeze({
    status: "attested" as const,
    provider: "npm" as const,
    reviewer_alias: alias(provenanceRaw.reviewer_alias),
    reference_alias: alias(provenanceRaw.reference_alias),
  });

  const releaseOwner = alias(root.release_owner);
  const rollbackOwner = alias(root.rollback_owner);
  if (releaseOwner === rollbackOwner) fail();
  const window = record(root.approval_window, ["starts_at", "ends_at"]);
  const startsAt = utc(window.starts_at);
  const endsAt = utc(window.ends_at);
  const preparedAt = utc(root.prepared_at);
  const startsMillis = Date.parse(startsAt);
  const endsMillis = Date.parse(endsAt);
  const preparedMillis = Date.parse(preparedAt);
  if (endsMillis <= startsMillis || endsMillis - startsMillis > 24 * 60 * 60 * 1000 || preparedMillis < startsMillis || preparedMillis > endsMillis) fail();

  const prepared = {
    package: PACKAGE,
    version,
    private: false,
    reviewed_application_revision: stringValue(root.reviewed_application_revision, SHA1, 40, 40),
    tarball_sha256: stringValue(root.tarball_sha256, SHA256, 64, 64),
    registry: REGISTRY,
    dist_tag: distTag,
    metadata: Object.freeze({ description, license, repository, keywords: keywords(metadata.keywords) }),
    metadata_approval: metadataApproval,
    registry_attestations: Object.freeze({ ownership, two_factor_authentication: twoFactor, provenance }),
    release_owner: releaseOwner,
    rollback_owner: rollbackOwner,
    approval_window: Object.freeze({ starts_at: startsAt, ends_at: endsAt }),
    prepared_at: preparedAt,
  } as const;
  const manifestDigest = createHash("sha256")
    .update("wheelrouter:typescript-sdk-release-manifest:v1\0", "utf8")
    .update(JSON.stringify(prepared), "utf8")
    .digest("hex");
  return Object.freeze({
    ...prepared,
    manifest_digest: manifestDigest,
    stage: "prepared_not_published",
    registry_verified: false,
    ownership_verified: false,
    two_factor_verified: false,
    provenance_verified: false,
    publication_authorized: false,
    completed_reference: null,
  });
}
