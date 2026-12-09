import { types as nodeTypes } from "node:util";

import { validateTypeScriptSdkReleasePlan } from "./typescript-sdk-release-plan";
import { validateTypeScriptSdkReviewedArtifact } from "./typescript-sdk-reviewed-artifact";

const SHA256 = /^[0-9a-f]{64}$/;
type SafeRecord = Record<string, unknown>;

export type TypeScriptSdkReviewedPublishBinding = Readonly<{
  package: "@wheelrouter/sdk";
  version: string;
  registry: "https://registry.npmjs.org/";
  dist_tag: string;
  reviewed_application_revision: string;
  plan_digest: string;
  artifact_digest: string;
  tarball_sha256: string;
  archive: Readonly<{
    entry_count: number;
    total_size_bytes: number;
    entries_digest: string;
  }>;
  publication_authorized: false;
}>;

function fail(): never {
  throw new Error("typescript_sdk_reviewed_publish_binding_invalid");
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

function integer(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value) < 0) fail();
  return Number(value);
}

function digest(value: unknown): string {
  if (typeof value !== "string" || !SHA256.test(value)) fail();
  return value;
}

export function bindTypeScriptSdkReviewedPublishCandidate(
  releasePlanInput: unknown,
  reviewedArtifactInput: unknown,
  observedInput: unknown,
): TypeScriptSdkReviewedPublishBinding {
  const plan = validateTypeScriptSdkReleasePlan(releasePlanInput);
  const artifact = validateTypeScriptSdkReviewedArtifact(plan, reviewedArtifactInput);
  const observed = record(observedInput, [
    "package",
    "version",
    "registry",
    "dist_tag",
    "reviewed_application_revision",
    "tarball_sha256",
    "archive",
  ]);
  const archive = record(observed.archive, ["entry_count", "total_size_bytes", "entries_digest"]);
  const entryCount = integer(archive.entry_count);
  const totalSizeBytes = integer(archive.total_size_bytes);
  const entriesDigest = digest(archive.entries_digest);
  const tarballSha256 = digest(observed.tarball_sha256);

  if (
    observed.package !== plan.package ||
    observed.version !== plan.version ||
    observed.registry !== plan.registry ||
    observed.dist_tag !== plan.dist_tag ||
    observed.reviewed_application_revision !== plan.reviewed_application_revision ||
    artifact.package !== plan.package ||
    artifact.version !== plan.version ||
    artifact.plan_digest !== plan.plan_digest ||
    artifact.reviewed_application_revision !== plan.reviewed_application_revision ||
    artifact.observed_application_revision !== plan.reviewed_application_revision ||
    artifact.worktree_clean !== true ||
    tarballSha256 !== artifact.tarball_sha256 ||
    entryCount !== artifact.archive.entry_count ||
    totalSizeBytes !== artifact.archive.total_size_bytes ||
    entriesDigest !== artifact.archive.entries_digest
  ) fail();

  return Object.freeze({
    package: plan.package,
    version: plan.version,
    registry: plan.registry,
    dist_tag: plan.dist_tag,
    reviewed_application_revision: plan.reviewed_application_revision,
    plan_digest: plan.plan_digest,
    artifact_digest: artifact.artifact_digest,
    tarball_sha256: artifact.tarball_sha256,
    archive: Object.freeze({
      entry_count: artifact.archive.entry_count,
      total_size_bytes: artifact.archive.total_size_bytes,
      entries_digest: artifact.archive.entries_digest,
    }),
    publication_authorized: false,
  });
}

export function validateTypeScriptSdkReviewedPublishBinding(
  input: unknown,
): TypeScriptSdkReviewedPublishBinding {
  try {
    const root = record(input, [
      "release_plan",
      "reviewed_artifact",
      "observed_tarball_sha256",
      "observed_archive",
    ]);
    const plan = validateTypeScriptSdkReleasePlan(root.release_plan);
    return bindTypeScriptSdkReviewedPublishCandidate(plan, root.reviewed_artifact, {
      package: plan.package,
      version: plan.version,
      registry: plan.registry,
      dist_tag: plan.dist_tag,
      reviewed_application_revision: plan.reviewed_application_revision,
      tarball_sha256: root.observed_tarball_sha256,
      archive: root.observed_archive,
    });
  } catch {
    return fail();
  }
}
