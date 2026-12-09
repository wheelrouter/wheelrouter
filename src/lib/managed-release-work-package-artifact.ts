import { isDeepStrictEqual } from "node:util";

import type { ManagedReleaseReadiness } from "./managed-release-readiness";
import {
  buildManagedReleaseWorkPackage,
  MANAGED_RELEASE_WORK_PACKAGE_SCHEMA,
} from "./managed-release-work-package";

const MAX_ARTIFACT_BYTES = 256 * 1024;
const SAFE_BLOCKER = /^[a-z0-9_]{1,120}$/;
const SAFE_SOURCE_BLOCKER = /^[a-z0-9_]{1,80}:[a-z0-9_]{1,120}$/;

export type ManagedReleaseWorkPackage = ReturnType<
  typeof buildManagedReleaseWorkPackage
>;
export type ManagedReleaseWorkPackageFormat = "json" | "markdown";

/**
 * Serializes a validated package. Markdown deliberately embeds the canonical
 * JSON artifact so the human handoff can be saved and checked byte-for-byte.
 */
export function serializeManagedReleaseWorkPackage(
  workPackage: ManagedReleaseWorkPackage,
  format: ManagedReleaseWorkPackageFormat,
): string {
  const validated = validateManagedReleaseWorkPackage(workPackage);
  const json = `${JSON.stringify(validated, null, 2)}\n`;
  if (format === "json") return json;

  const rows = validated.work_items.map((item) => {
    const blockedBy = item.blocked_by.length
      ? item.blocked_by.join(", ")
      : "—";
    const command = item.command ?? (item.planned_command ? "suppressed" : "manual");
    return `| ${item.order} | ${item.status} | ${item.gate_id} | ${item.action} | ${blockedBy} | ${command} |`;
  });

  return [
    "# Managed release work package",
    "",
    `- Schema: \`${validated.schema}\``,
    `- Source SHA-256: \`${validated.source_sha256}\``,
    `- Release ready: **${validated.ready ? "yes" : "no"}**`,
    `- Ready work items: **${validated.sequencing.ready_items}**`,
    `- Blocked work items: **${validated.sequencing.blocked_items}**`,
    "- Mode: read-only planning; this document does not execute commands.",
    "",
    "## Work items",
    "",
    "| Order | Status | Gate | Action | Blocked by | Command |",
    "| ---: | --- | --- | --- | --- | --- |",
    ...(rows.length ? rows : ["| — | — | — | No pending work | — | — |"]),
    "",
    "Blocked commands are suppressed. `planned_command` is retained only in the canonical artifact for planning and must not be executed until the item is ready.",
    "",
    "## Canonical artifact",
    "",
    "```json managed-release-work-package",
    json.trimEnd(),
    "```",
    "",
  ].join("\n");
}

/** Parses JSON or the exact canonical Markdown representation and rechecks it. */
export function parseManagedReleaseWorkPackageArtifact(
  raw: string,
): ManagedReleaseWorkPackage {
  if (!raw || Buffer.byteLength(raw, "utf8") > MAX_ARTIFACT_BYTES) {
    throw new Error("managed_release_work_package_artifact_invalid");
  }

  const trimmed = raw.trimStart();
  if (trimmed.startsWith("{")) {
    return validateManagedReleaseWorkPackage(parseJson(raw));
  }

  const marker = "```json managed-release-work-package\n";
  const markerIndex = raw.indexOf(marker);
  if (markerIndex < 0 || raw.indexOf(marker, markerIndex + marker.length) >= 0) {
    throw new Error("managed_release_work_package_artifact_invalid");
  }
  const payloadStart = markerIndex + marker.length;
  const payloadEnd = raw.indexOf("\n```", payloadStart);
  if (payloadEnd < 0) {
    throw new Error("managed_release_work_package_artifact_invalid");
  }
  const workPackage = validateManagedReleaseWorkPackage(
    parseJson(raw.slice(payloadStart, payloadEnd)),
  );
  if (raw !== serializeManagedReleaseWorkPackage(workPackage, "markdown")) {
    throw new Error("managed_release_work_package_artifact_invalid");
  }
  return workPackage;
}

export function validateManagedReleaseWorkPackage(
  value: unknown,
): ManagedReleaseWorkPackage {
  const record = strictRecord(value, [
    "object",
    "schema",
    "ready",
    "mode",
    "source",
    "source_sha256",
    "work_items",
    "sequencing",
    "safety",
  ]);
  if (
    record.object !== "managed_release_work_package" ||
    record.schema !== MANAGED_RELEASE_WORK_PACKAGE_SCHEMA ||
    record.mode !== "read_only_planning"
  ) {
    throw new Error("managed_release_work_package_artifact_invalid");
  }

  const source = strictRecord(record.source, [
    "object",
    "ready",
    "billing_environment",
    "gates",
    "blockers",
  ]);
  if (
    source.object !== "managed_release_readiness" ||
    typeof source.ready !== "boolean" ||
    (source.billing_environment !== "test" &&
      source.billing_environment !== "live") ||
    !Array.isArray(source.gates) ||
    source.gates.length !== 9 ||
    !safeBlockers(source.blockers, SAFE_SOURCE_BLOCKER)
  ) {
    throw new Error("managed_release_work_package_artifact_invalid");
  }

  const gates = source.gates.map((value) => {
    const gate = strictRecord(value, ["id", "ready", "enabled", "blockers"]);
    if (
      typeof gate.id !== "string" ||
      typeof gate.ready !== "boolean" ||
      typeof gate.enabled !== "boolean" ||
      !safeBlockers(gate.blockers, SAFE_BLOCKER)
    ) {
      throw new Error("managed_release_work_package_artifact_invalid");
    }
    return {
      id: gate.id,
      ready: gate.ready,
      enabled: gate.enabled,
      blockers: [...gate.blockers],
    };
  });

  const readiness: ManagedReleaseReadiness = {
    object: "managed_release_readiness",
    ready: source.ready,
    mode: "read_only_preflight",
    billing_environment: source.billing_environment,
    gates,
    blockers: [...source.blockers],
    side_effects: {
      exposes_secret_values: false,
      accesses_network: false,
      accesses_database: false,
      calls_payment_provider: false,
      calls_inference_provider: false,
      mutates_state: false,
    },
  };

  let expected: ManagedReleaseWorkPackage;
  try {
    expected = buildManagedReleaseWorkPackage(readiness);
  } catch {
    throw new Error("managed_release_work_package_artifact_invalid");
  }
  if (!isDeepStrictEqual(value, expected)) {
    throw new Error("managed_release_work_package_artifact_invalid");
  }
  return expected;
}

function safeBlockers(
  value: unknown,
  pattern: RegExp,
): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= 100 &&
    value.every((blocker) =>
      typeof blocker === "string" ? pattern.test(blocker) : false,
    )
  );
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("managed_release_work_package_artifact_invalid");
  }
}

function strictRecord(value: unknown, allowedKeys: readonly string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("managed_release_work_package_artifact_invalid");
  }
  const record = value as Record<string, unknown>;
  const allowed = new Set(allowedKeys);
  if (Object.keys(record).some((key) => !allowed.has(key))) {
    throw new Error("managed_release_work_package_artifact_invalid");
  }
  return record;
}
