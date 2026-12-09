import { describe, expect, it } from "vitest";

import {
  PRODUCTION_MIGRATION_EVIDENCE_ISSUES,
  PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS,
  validateProductionMigrationEvidence,
} from "./production-migration-evidence";

function validEvidence(): Record<string, unknown> {
  return {
    schema: "ai_gateway.production_migration_evidence.v1",
    status: "accepted",
    environment: "production",
    application_commit: "a".repeat(40),
    database_target_alias: "prod-primary",
    applied_migrations: [...PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS],
    backup_evidence_id: "backup-2026-09-26",
    restore_evidence_id: "restore-test-2026-09-26",
    change_window_id: "change-1842",
    migration_operator: "database-operator",
    rollback_owner: "incident-commander",
    backup_created_at: "2026-09-26T08:00:00Z",
    restore_tested_at: "2026-09-26T08:15:00Z",
    applied_at: "2026-09-26T09:15:00Z",
    change_window_starts_at: "2026-09-26T09:00:00Z",
    change_window_ends_at: "2026-09-26T10:00:00Z",
  };
}

describe("validateProductionMigrationEvidence", () => {
  it("accepts a complete production migration evidence document", () => {
    expect(validateProductionMigrationEvidence(validEvidence())).toEqual({
      accepted: true,
      issues: [],
    });
  });

  it.each([null, [], "evidence", new Date(), Object.create({})])(
    "rejects a non-ordinary JSON object: %o",
    input => {
      expect(validateProductionMigrationEvidence(input).issues).toEqual([
        PRODUCTION_MIGRATION_EVIDENCE_ISSUES.evidenceInvalid,
      ]);
    },
  );

  it("rejects proxies without leaking trapped values", () => {
    const input = new Proxy(validEvidence(), {
      ownKeys() {
        throw new Error("postgresql://operator:secret@production.internal/database");
      },
    });
    const output = validateProductionMigrationEvidence(input);

    expect(output.issues).toEqual([
      PRODUCTION_MIGRATION_EVIDENCE_ISSUES.evidenceInvalid,
    ]);
    expect(JSON.stringify(output)).not.toContain("secret");
  });

  it("rejects accessors without invoking them", () => {
    let invoked = false;
    const input = validEvidence();
    Object.defineProperty(input, "database_target_alias", {
      enumerable: true,
      get() {
        invoked = true;
        return "prod-primary";
      },
    });

    expect(validateProductionMigrationEvidence(input).issues).toEqual([
      PRODUCTION_MIGRATION_EVIDENCE_ISSUES.evidenceInvalid,
    ]);
    expect(invoked).toBe(false);
  });

  it.each(["extra", "missing"])("rejects %s top-level fields", mode => {
    const input = validEvidence();
    if (mode === "extra") input.secret = "do-not-echo";
    else delete input.rollback_owner;

    const output = validateProductionMigrationEvidence(input);
    expect(output.issues).toEqual([PRODUCTION_MIGRATION_EVIDENCE_ISSUES.fieldsInvalid]);
    expect(JSON.stringify(output)).not.toContain("do-not-echo");
  });

  it.each([
    ["schema", "other", PRODUCTION_MIGRATION_EVIDENCE_ISSUES.schemaInvalid],
    ["status", "pending", PRODUCTION_MIGRATION_EVIDENCE_ISSUES.statusInvalid],
    ["environment", "staging", PRODUCTION_MIGRATION_EVIDENCE_ISSUES.environmentInvalid],
    ["application_commit", "A".repeat(40), PRODUCTION_MIGRATION_EVIDENCE_ISSUES.applicationCommitInvalid],
    ["application_commit", "a".repeat(39), PRODUCTION_MIGRATION_EVIDENCE_ISSUES.applicationCommitInvalid],
  ] as const)("rejects invalid %s", (field, value, issue) => {
    const input = validEvidence();
    input[field] = value;
    expect(validateProductionMigrationEvidence(input).issues).toContain(issue);
  });

  it.each([
    "https://database.example.com",
    "postgresql://user:password@db.example.com/app",
    "user:password@host",
    "prod/database",
    "prod?password=secret",
    " alias",
    "a".repeat(64),
  ])("rejects unsafe database aliases without echoing them: %s", alias => {
    const input = validEvidence();
    input.database_target_alias = alias;
    const output = validateProductionMigrationEvidence(input);
    expect(output.issues).toContain(
      PRODUCTION_MIGRATION_EVIDENCE_ISSUES.databaseTargetAliasInvalid,
    );
    expect(JSON.stringify(output)).not.toContain(alias);
  });

  it("requires the exact migration sequence", () => {
    for (const migrations of [
      PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS.slice(1),
      [...PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS].reverse(),
      [...PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS, "0104_unapproved.sql"],
    ]) {
      const input = validEvidence();
      input.applied_migrations = migrations;
      expect(validateProductionMigrationEvidence(input).issues).toContain(
        PRODUCTION_MIGRATION_EVIDENCE_ISSUES.appliedMigrationsInvalid,
      );
    }
  });

  it("rejects accessor, proxy, sparse, and decorated migration arrays", () => {
    let invoked = false;
    const accessor = [...PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS];
    Object.defineProperty(accessor, "0", {
      enumerable: true,
      get() {
        invoked = true;
        return PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS[0];
      },
    });
    const proxy = new Proxy([...PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS], {});
    const sparse = new Array(PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS.length);
    const decorated = [...PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS] as string[] & {
      extra?: string;
    };
    decorated.extra = "secret";

    for (const migrations of [accessor, proxy, sparse, decorated]) {
      const input = validEvidence();
      input.applied_migrations = migrations;
      expect(validateProductionMigrationEvidence(input).issues).toContain(
        PRODUCTION_MIGRATION_EVIDENCE_ISSUES.appliedMigrationsInvalid,
      );
    }
    expect(invoked).toBe(false);
  });

  it.each([
    ["backup_evidence_id", ""],
    ["restore_evidence_id", " leading-space"],
    ["change_window_id", "line\nbreak"],
    ["migration_operator", "a".repeat(129)],
    ["rollback_owner", "trailing-space "],
  ])("rejects unsafe bounded text in %s", (field, value) => {
    const input = validEvidence();
    input[field] = value;
    expect(validateProductionMigrationEvidence(input).issues).toContain(
      PRODUCTION_MIGRATION_EVIDENCE_ISSUES.evidenceTextInvalid,
    );
  });

  it.each([
    ["backup_created_at", "not-a-date"],
    ["restore_tested_at", "2026-09-26"],
    ["applied_at", "2026-13-26T09:15:00Z"],
    ["change_window_starts_at", "2026-09-26T09:00:00"],
    ["change_window_ends_at", ""],
  ])("rejects an invalid ISO timestamp in %s", (field, value) => {
    const input = validEvidence();
    input[field] = value;
    expect(validateProductionMigrationEvidence(input).issues).toContain(
      PRODUCTION_MIGRATION_EVIDENCE_ISSUES.timestampInvalid,
    );
  });

  it("requires the change window start to precede its end", () => {
    const input = validEvidence();
    input.change_window_ends_at = input.change_window_starts_at;
    expect(validateProductionMigrationEvidence(input).issues).toContain(
      PRODUCTION_MIGRATION_EVIDENCE_ISSUES.changeWindowInvalid,
    );
  });

  it.each([
    ["applied_at", "2026-09-26T08:59:59Z"],
    ["applied_at", "2026-09-26T10:00:01Z"],
    ["backup_created_at", "2026-09-26T09:16:00Z"],
    ["restore_tested_at", "2026-09-26T09:16:00Z"],
  ])("rejects an inconsistent migration timeline in %s", (field, value) => {
    const input = validEvidence();
    input[field] = value;
    expect(validateProductionMigrationEvidence(input).issues).toContain(
      PRODUCTION_MIGRATION_EVIDENCE_ISSUES.changeWindowInvalid,
    );
  });

  it("returns deeply frozen fixed issues without echoing input", () => {
    const accepted = validateProductionMigrationEvidence(validEvidence());
    const input = validEvidence();
    input.database_target_alias = "postgresql://user:secret@db/prod";
    const rejected = validateProductionMigrationEvidence(input);

    for (const output of [accepted, rejected]) {
      expect(Object.isFrozen(output)).toBe(true);
      expect(Object.isFrozen(output.issues)).toBe(true);
      for (const issue of output.issues) expect(Object.isFrozen(issue)).toBe(true);
    }
    expect(JSON.stringify(rejected)).not.toContain("secret");
  });
});
