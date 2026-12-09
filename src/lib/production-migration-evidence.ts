import { types as nodeTypes } from "node:util";

export const PRODUCTION_MIGRATION_EVIDENCE_SCHEMA =
  "ai_gateway.production_migration_evidence.v1" as const;

export const PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS = Object.freeze([
  "0099_fusion_runs.sql",
  "0100_provider_channel_billing_attribution.sql",
  "0101_observability_delivery_events.sql",
  "0102_observability_destination_audit_events.sql",
  "0103_usage_guardrail_audit_counts.sql",
] as const);

export const PRODUCTION_MIGRATION_EVIDENCE_ISSUES = Object.freeze({
  evidenceInvalid: Object.freeze({ code: "production_migration_evidence_invalid" }),
  fieldsInvalid: Object.freeze({ code: "production_migration_evidence_fields_invalid" }),
  schemaInvalid: Object.freeze({ code: "production_migration_evidence_schema_invalid" }),
  statusInvalid: Object.freeze({ code: "production_migration_evidence_status_invalid" }),
  environmentInvalid: Object.freeze({ code: "production_migration_evidence_environment_invalid" }),
  applicationCommitInvalid: Object.freeze({ code: "production_migration_evidence_application_commit_invalid" }),
  databaseTargetAliasInvalid: Object.freeze({ code: "production_migration_evidence_database_target_alias_invalid" }),
  appliedMigrationsInvalid: Object.freeze({ code: "production_migration_evidence_applied_migrations_invalid" }),
  evidenceTextInvalid: Object.freeze({ code: "production_migration_evidence_text_invalid" }),
  timestampInvalid: Object.freeze({ code: "production_migration_evidence_timestamp_invalid" }),
  changeWindowInvalid: Object.freeze({ code: "production_migration_evidence_change_window_invalid" }),
} as const);

type ProductionMigrationEvidenceIssue =
  (typeof PRODUCTION_MIGRATION_EVIDENCE_ISSUES)[keyof typeof PRODUCTION_MIGRATION_EVIDENCE_ISSUES];

export type ProductionMigrationEvidenceValidation = Readonly<{
  accepted: boolean;
  issues: readonly ProductionMigrationEvidenceIssue[];
}>;

type SafeRecord = Record<string, unknown>;

const TOP_LEVEL_FIELDS = Object.freeze([
  "schema",
  "status",
  "environment",
  "application_commit",
  "database_target_alias",
  "applied_migrations",
  "backup_evidence_id",
  "restore_evidence_id",
  "change_window_id",
  "migration_operator",
  "rollback_owner",
  "backup_created_at",
  "restore_tested_at",
  "applied_at",
  "change_window_starts_at",
  "change_window_ends_at",
] as const);

const LOWERCASE_COMMIT_PATTERN = /^[0-9a-f]{40}$/;
const SAFE_ALIAS_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;
const SAFE_TEXT_PATTERN = /^[^\u0000-\u001f\u007f]{1,128}$/;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

function isProxy(value: object): boolean {
  try {
    return nodeTypes.isProxy(value);
  } catch {
    return true;
  }
}

function readOrdinaryRecord(input: unknown): SafeRecord | null {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input) ||
    isProxy(input)
  ) {
    return null;
  }

  try {
    const prototype = Reflect.getPrototypeOf(input);
    if (prototype !== Object.prototype && prototype !== null) return null;

    const keys = Reflect.ownKeys(input);
    if (keys.some(key => typeof key !== "string")) return null;

    const descriptors = Object.getOwnPropertyDescriptors(input);
    const record: SafeRecord = Object.create(null) as SafeRecord;
    for (const key of keys) {
      if (typeof key !== "string") return null;
      const descriptor = descriptors[key];
      if (!descriptor || !("value" in descriptor) || !descriptor.enumerable) return null;
      record[key] = descriptor.value;
    }
    return record;
  } catch {
    return null;
  }
}

function readOrdinaryStringArray(input: unknown): readonly string[] | null {
  if (typeof input !== "object" || input === null || isProxy(input)) return null;
  if (!Array.isArray(input)) return null;

  try {
    if (Reflect.getPrototypeOf(input) !== Array.prototype) return null;
    const keys = Reflect.ownKeys(input);
    const descriptors = Object.getOwnPropertyDescriptors(input);
    if (
      keys.some(
        key =>
          typeof key !== "string" ||
          (key !== "length" && !/^(0|[1-9]\d*)$/.test(key)),
      )
    ) {
      return null;
    }

    const values: string[] = [];
    for (let index = 0; index < input.length; index += 1) {
      const descriptor = descriptors[String(index)];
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

function isSafeText(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value === value.trim() &&
    SAFE_TEXT_PATTERN.test(value)
  );
}

function parseIsoTimestamp(value: unknown): number | null {
  if (typeof value !== "string" || !ISO_TIMESTAMP_PATTERN.test(value)) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function result(
  issues: readonly ProductionMigrationEvidenceIssue[],
): ProductionMigrationEvidenceValidation {
  const frozenIssues = Object.freeze([...issues]);
  return Object.freeze({ accepted: frozenIssues.length === 0, issues: frozenIssues });
}

export function validateProductionMigrationEvidence(
  input: unknown,
): ProductionMigrationEvidenceValidation {
  const evidence = readOrdinaryRecord(input);
  if (!evidence) return result([PRODUCTION_MIGRATION_EVIDENCE_ISSUES.evidenceInvalid]);

  const keys = Object.keys(evidence);
  if (
    keys.length !== TOP_LEVEL_FIELDS.length ||
    TOP_LEVEL_FIELDS.some(field => !Object.hasOwn(evidence, field))
  ) {
    return result([PRODUCTION_MIGRATION_EVIDENCE_ISSUES.fieldsInvalid]);
  }

  const issues: ProductionMigrationEvidenceIssue[] = [];
  if (evidence.schema !== PRODUCTION_MIGRATION_EVIDENCE_SCHEMA) {
    issues.push(PRODUCTION_MIGRATION_EVIDENCE_ISSUES.schemaInvalid);
  }
  if (evidence.status !== "accepted") {
    issues.push(PRODUCTION_MIGRATION_EVIDENCE_ISSUES.statusInvalid);
  }
  if (evidence.environment !== "production") {
    issues.push(PRODUCTION_MIGRATION_EVIDENCE_ISSUES.environmentInvalid);
  }
  if (
    typeof evidence.application_commit !== "string" ||
    !LOWERCASE_COMMIT_PATTERN.test(evidence.application_commit)
  ) {
    issues.push(PRODUCTION_MIGRATION_EVIDENCE_ISSUES.applicationCommitInvalid);
  }
  if (
    typeof evidence.database_target_alias !== "string" ||
    !SAFE_ALIAS_PATTERN.test(evidence.database_target_alias)
  ) {
    issues.push(PRODUCTION_MIGRATION_EVIDENCE_ISSUES.databaseTargetAliasInvalid);
  }

  const migrations = readOrdinaryStringArray(evidence.applied_migrations);
  if (
    !migrations ||
    migrations.length !== PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS.length ||
    migrations.some(
      (migration, index) => migration !== PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS[index],
    )
  ) {
    issues.push(PRODUCTION_MIGRATION_EVIDENCE_ISSUES.appliedMigrationsInvalid);
  }

  const safeTextFields = [
    "backup_evidence_id",
    "restore_evidence_id",
    "change_window_id",
    "migration_operator",
    "rollback_owner",
  ] as const;
  if (safeTextFields.some(field => !isSafeText(evidence[field]))) {
    issues.push(PRODUCTION_MIGRATION_EVIDENCE_ISSUES.evidenceTextInvalid);
  }

  const backupCreatedAt = parseIsoTimestamp(evidence.backup_created_at);
  const restoreTestedAt = parseIsoTimestamp(evidence.restore_tested_at);
  const appliedAt = parseIsoTimestamp(evidence.applied_at);
  const windowStartsAt = parseIsoTimestamp(evidence.change_window_starts_at);
  const windowEndsAt = parseIsoTimestamp(evidence.change_window_ends_at);
  if (
    backupCreatedAt === null ||
    restoreTestedAt === null ||
    appliedAt === null ||
    windowStartsAt === null ||
    windowEndsAt === null
  ) {
    issues.push(PRODUCTION_MIGRATION_EVIDENCE_ISSUES.timestampInvalid);
  } else if (
    windowStartsAt >= windowEndsAt ||
    appliedAt < windowStartsAt ||
    appliedAt > windowEndsAt ||
    backupCreatedAt > appliedAt ||
    restoreTestedAt > appliedAt
  ) {
    issues.push(PRODUCTION_MIGRATION_EVIDENCE_ISSUES.changeWindowInvalid);
  }

  return result(issues);
}
