import { createHash } from "node:crypto";
import { types as nodeTypes } from "node:util";

const PACKAGE = "@wheelrouter/sdk";
const REGISTRY = "https://registry.npmjs.org/";
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const SHA1 = /^[0-9a-f]{40}$/;
const DIST_TAG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,213}$/;
const ALIAS = /^[a-z0-9][a-z0-9._:-]{2,127}$/;
const KEYWORD = /^[a-z0-9][a-z0-9-]{1,63}$/;
const UTC_SECONDS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const REPOSITORY = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
type SafeRecord = Record<string, unknown>;

export type TypeScriptSdkReleasePlan = Readonly<{
  package: "@wheelrouter/sdk"; version: string; registry: "https://registry.npmjs.org/"; dist_tag: string;
  metadata: Readonly<{ description: string; license: string; repository: string; keywords: readonly string[] }>;
  metadata_approval: Readonly<{ status: "approved"; reviewer_alias: string; reference_alias: string }>;
  reviewed_application_revision: string; release_owner: string; rollback_owner: string;
  approval_window: Readonly<{ starts_at: string; ends_at: string }>; approved_at: string;
  plan_digest: string; stage: "approved_for_offline_pack"; publication_authorized: false; completed_reference: null;
}>;

function fail(): never { throw new Error("typescript_sdk_release_plan_invalid"); }
function record(value: unknown, keys: readonly string[]): SafeRecord {
  if (!value || typeof value !== "object" || Array.isArray(value) || nodeTypes.isProxy(value)) fail();
  try {
    const prototype = Reflect.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) fail();
    const ownKeys = Reflect.ownKeys(value);
    if (ownKeys.some(key => typeof key !== "string") || ownKeys.length !== keys.length || ownKeys.some(key => !keys.includes(String(key)))) fail();
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const result: SafeRecord = Object.create(null) as SafeRecord;
    for (const key of ownKeys) {
      if (typeof key !== "string") fail();
      const descriptor = descriptors[key];
      if (!descriptor?.enumerable || !("value" in descriptor)) fail();
      result[key] = descriptor.value;
    }
    return result;
  } catch { return fail(); }
}
function text(value: unknown, pattern: RegExp, min = 1, max = 280): string {
  if (typeof value !== "string" || value.length < min || value.length > max || !pattern.test(value)) fail();
  return value;
}
function alias(value: unknown): string { return text(value, ALIAS, 3, 128); }
function utc(value: unknown): string {
  const result = text(value, UTC_SECONDS, 20, 20);
  const millis = Date.parse(result);
  if (!Number.isFinite(millis) || new Date(millis).toISOString().replace(".000Z", "Z") !== result) fail();
  return result;
}
function keywordList(value: unknown): readonly string[] {
  if (!Array.isArray(value) || nodeTypes.isProxy(value) || Reflect.getPrototypeOf(value) !== Array.prototype || value.length < 1 || value.length > 20) fail();
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const keys = Reflect.ownKeys(value);
  if (keys.length !== value.length + 1 || keys.some(key => typeof key !== "string" || (key !== "length" && !/^(0|[1-9]\d*)$/.test(key)))) fail();
  const result = Array.from({ length: value.length }, (_, index) => {
    const descriptor = descriptors[String(index)];
    if (!descriptor?.enumerable || !("value" in descriptor)) fail();
    return text(descriptor.value, KEYWORD, 2, 64);
  });
  if (new Set(result).size !== result.length) fail();
  return Object.freeze(result);
}

export function buildTypeScriptSdkReleasePlan(input: unknown): TypeScriptSdkReleasePlan {
  const root = record(input, ["package", "version", "registry", "dist_tag", "metadata", "metadata_approval", "reviewed_application_revision", "release_owner", "rollback_owner", "approval_window", "approved_at"]);
  if (root.package !== PACKAGE || root.registry !== REGISTRY) fail();
  const version = text(root.version, SEMVER, 5, 128);
  if (version === "0.0.0" || version.startsWith("0.0.0-")) fail();
  const distTag = text(root.dist_tag, DIST_TAG, 1, 214);
  if (SEMVER.test(distTag)) fail();
  const metadata = record(root.metadata, ["description", "license", "repository", "keywords"]);
  const description = text(metadata.description, /^[^\u0000-\u001f\u007f]+$/, 20, 280);
  if (/^(?:todo|tbd)$/i.test(description)) fail();
  const license = text(metadata.license, /^[A-Za-z0-9-.+ ]+$/, 2, 64);
  if (/^(?:unlicensed|see license in license)$/i.test(license)) fail();
  const repository = text(metadata.repository, REPOSITORY, 20, 240);
  const approval = record(root.metadata_approval, ["status", "reviewer_alias", "reference_alias"]);
  if (approval.status !== "approved") fail();
  const releaseOwner = alias(root.release_owner);
  const rollbackOwner = alias(root.rollback_owner);
  if (releaseOwner === rollbackOwner) fail();
  const window = record(root.approval_window, ["starts_at", "ends_at"]);
  const startsAt = utc(window.starts_at); const endsAt = utc(window.ends_at); const approvedAt = utc(root.approved_at);
  const starts = Date.parse(startsAt); const ends = Date.parse(endsAt); const approved = Date.parse(approvedAt);
  if (ends <= starts || ends - starts > 86_400_000 || approved < starts || approved > ends) fail();
  const fields = {
    package: PACKAGE, version, registry: REGISTRY, dist_tag: distTag,
    metadata: Object.freeze({ description, license, repository, keywords: keywordList(metadata.keywords) }),
    metadata_approval: Object.freeze({ status: "approved" as const, reviewer_alias: alias(approval.reviewer_alias), reference_alias: alias(approval.reference_alias) }),
    reviewed_application_revision: text(root.reviewed_application_revision, SHA1, 40, 40),
    release_owner: releaseOwner, rollback_owner: rollbackOwner,
    approval_window: Object.freeze({ starts_at: startsAt, ends_at: endsAt }), approved_at: approvedAt,
  } as const;
  const planDigest = createHash("sha256").update("wheelrouter:typescript-sdk-release-plan:v1\0", "utf8").update(JSON.stringify(fields), "utf8").digest("hex");
  return Object.freeze({ ...fields, plan_digest: planDigest, stage: "approved_for_offline_pack", publication_authorized: false, completed_reference: null });
}

export function validateTypeScriptSdkReleasePlan(input: unknown): TypeScriptSdkReleasePlan {
  const plan = record(input, ["package", "version", "registry", "dist_tag", "metadata", "metadata_approval", "reviewed_application_revision", "release_owner", "rollback_owner", "approval_window", "approved_at", "plan_digest", "stage", "publication_authorized", "completed_reference"]);
  if (plan.stage !== "approved_for_offline_pack" || plan.publication_authorized !== false || plan.completed_reference !== null) fail();
  const rebuilt = buildTypeScriptSdkReleasePlan({
    package: plan.package, version: plan.version, registry: plan.registry, dist_tag: plan.dist_tag,
    metadata: plan.metadata, metadata_approval: plan.metadata_approval,
    reviewed_application_revision: plan.reviewed_application_revision,
    release_owner: plan.release_owner, rollback_owner: plan.rollback_owner,
    approval_window: plan.approval_window, approved_at: plan.approved_at,
  });
  if (plan.plan_digest !== rebuilt.plan_digest) fail();
  return rebuilt;
}
