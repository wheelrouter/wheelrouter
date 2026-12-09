import { createHash } from "node:crypto";
import { types as nodeTypes } from "node:util";

import {
  type TypeScriptSdkReleasePlan,
  validateTypeScriptSdkReleasePlan,
} from "./typescript-sdk-release-plan";

const SHA256 = /^[0-9a-f]{64}$/;
const SHA1 = /^[0-9a-f]{40}$/;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const UTC_SECONDS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const MAX_ENTRY_COUNT = 256;
const MAX_ARCHIVE_BYTES = 32 * 1024 * 1024;
type SafeRecord = Record<string, unknown>;

export type TypeScriptSdkReviewedArtifact = Readonly<{
  package: "@wheelrouter/sdk";
  version: string;
  plan_digest: string;
  reviewed_application_revision: string;
  observed_application_revision: string;
  worktree_clean: true;
  generated_package_json_sha256: string;
  tarball_sha256: string;
  archive: Readonly<{
    entry_count: number;
    total_size_bytes: number;
    entries_digest: string;
  }>;
  pack_tool: Readonly<{ name: "npm"; version: string }>;
  created_at: string;
  artifact_digest: string;
  stage: "packed_not_published";
  publication_authorized: false;
  completed_reference: null;
}>;

function fail(): never {
  throw new Error("typescript_sdk_reviewed_artifact_invalid");
}

function record(value: unknown, keys: readonly string[]): SafeRecord {
  if (!value || typeof value !== "object" || Array.isArray(value) || nodeTypes.isProxy(value)) fail();
  try {
    const prototype = Reflect.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) fail();
    const ownKeys = Reflect.ownKeys(value);
    if (
      ownKeys.some(key => typeof key !== "string") ||
      ownKeys.length !== keys.length ||
      ownKeys.some(key => !keys.includes(String(key)))
    ) fail();
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const result: SafeRecord = Object.create(null) as SafeRecord;
    for (const key of ownKeys) {
      if (typeof key !== "string") fail();
      const descriptor = descriptors[key];
      if (!descriptor?.enumerable || !("value" in descriptor)) fail();
      result[key] = descriptor.value;
    }
    return result;
  } catch {
    return fail();
  }
}

function text(value: unknown, pattern: RegExp, min: number, max: number): string {
  if (typeof value !== "string" || value.length < min || value.length > max || !pattern.test(value)) fail();
  return value;
}

function utc(value: unknown): string {
  const result = text(value, UTC_SECONDS, 20, 20);
  const millis = Date.parse(result);
  if (!Number.isFinite(millis) || new Date(millis).toISOString().replace(".000Z", "Z") !== result) fail();
  return result;
}

function boundedInteger(value: unknown, minimum: number, maximum: number): number {
  if (!Number.isSafeInteger(value) || Number(value) < minimum || Number(value) > maximum) fail();
  return Number(value);
}

export function buildTypeScriptSdkReviewedArtifact(
  releasePlanInput: unknown,
  input: unknown,
): TypeScriptSdkReviewedArtifact {
  const plan = validateTypeScriptSdkReleasePlan(releasePlanInput);
  const root = record(input, [
    "observed_application_revision",
    "worktree_clean",
    "generated_package_json_sha256",
    "tarball_sha256",
    "archive",
    "pack_tool",
    "created_at",
  ]);
  const observedRevision = text(root.observed_application_revision, SHA1, 40, 40);
  if (observedRevision !== plan.reviewed_application_revision || root.worktree_clean !== true) fail();
  const archive = record(root.archive, ["entry_count", "total_size_bytes", "entries_digest"]);
  const packTool = record(root.pack_tool, ["name", "version"]);
  if (packTool.name !== "npm") fail();
  const createdAt = utc(root.created_at);
  if (
    Date.parse(createdAt) < Date.parse(plan.approval_window.starts_at) ||
    Date.parse(createdAt) > Date.parse(plan.approval_window.ends_at)
  ) fail();

  const fields = {
    package: plan.package,
    version: plan.version,
    plan_digest: plan.plan_digest,
    reviewed_application_revision: plan.reviewed_application_revision,
    observed_application_revision: observedRevision,
    worktree_clean: true as const,
    generated_package_json_sha256: text(root.generated_package_json_sha256, SHA256, 64, 64),
    tarball_sha256: text(root.tarball_sha256, SHA256, 64, 64),
    archive: Object.freeze({
      entry_count: boundedInteger(archive.entry_count, 1, MAX_ENTRY_COUNT),
      total_size_bytes: boundedInteger(archive.total_size_bytes, 1, MAX_ARCHIVE_BYTES),
      entries_digest: text(archive.entries_digest, SHA256, 64, 64),
    }),
    pack_tool: Object.freeze({
      name: "npm" as const,
      version: text(packTool.version, SEMVER, 5, 128),
    }),
    created_at: createdAt,
  } as const;
  const artifactDigest = createHash("sha256")
    .update("wheelrouter:typescript-sdk-reviewed-artifact:v1\0", "utf8")
    .update(JSON.stringify(fields), "utf8")
    .digest("hex");
  return Object.freeze({
    ...fields,
    artifact_digest: artifactDigest,
    stage: "packed_not_published",
    publication_authorized: false,
    completed_reference: null,
  });
}

export function validateTypeScriptSdkReviewedArtifact(
  releasePlan: TypeScriptSdkReleasePlan | unknown,
  input: unknown,
): TypeScriptSdkReviewedArtifact {
  const artifact = record(input, [
    "package",
    "version",
    "plan_digest",
    "reviewed_application_revision",
    "observed_application_revision",
    "worktree_clean",
    "generated_package_json_sha256",
    "tarball_sha256",
    "archive",
    "pack_tool",
    "created_at",
    "artifact_digest",
    "stage",
    "publication_authorized",
    "completed_reference",
  ]);
  if (
    artifact.stage !== "packed_not_published" ||
    artifact.publication_authorized !== false ||
    artifact.completed_reference !== null
  ) fail();
  const rebuilt = buildTypeScriptSdkReviewedArtifact(releasePlan, {
    observed_application_revision: artifact.observed_application_revision,
    worktree_clean: artifact.worktree_clean,
    generated_package_json_sha256: artifact.generated_package_json_sha256,
    tarball_sha256: artifact.tarball_sha256,
    archive: artifact.archive,
    pack_tool: artifact.pack_tool,
    created_at: artifact.created_at,
  });
  if (
    artifact.package !== rebuilt.package ||
    artifact.version !== rebuilt.version ||
    artifact.plan_digest !== rebuilt.plan_digest ||
    artifact.reviewed_application_revision !== rebuilt.reviewed_application_revision ||
    artifact.artifact_digest !== rebuilt.artifact_digest
  ) fail();
  return rebuilt;
}
