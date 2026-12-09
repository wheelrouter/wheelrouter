import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

import { afterAll, describe, expect, it } from "vitest";

import { PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS } from "./production-migration-evidence";

const root = process.cwd();
const script = resolve(root, "scripts/check-production-migration-evidence.ts");
const sandbox = mkdtempSync(resolve(tmpdir(), "production-migration-evidence-cli-"));
const commit = "a".repeat(40);
const secret = "postgresql://operator:secret@production.internal/database";

function fixture(overrides: Record<string, unknown> = {}) {
  return {
    schema: "ai_gateway.production_migration_evidence.v1",
    status: "accepted",
    environment: "production",
    application_commit: commit,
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
    ...overrides,
  };
}

function writeFixture(name: string, value: string | Record<string, unknown>) {
  const path = resolve(sandbox, name);
  const contents = typeof value === "string" ? value : JSON.stringify(value);
  writeFileSync(path, contents);
  return {
    path,
    sha256: createHash("sha256").update(contents).digest("hex"),
  };
}

function run(args: readonly string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", script, ...args], {
    cwd: root,
    encoding: "utf8",
  });
}

function output(result: ReturnType<typeof run>) {
  expect(result.stderr).toBe("");
  expect(`${result.stdout}${result.stderr}`).not.toContain(secret);
  return JSON.parse(result.stdout) as { ready: boolean; issues: string[] };
}

function args(path: string, sha256: string, expectedCommit = commit) {
  return [
    "--file",
    path,
    "--expected-sha256",
    sha256,
    "--expected-commit",
    expectedCommit,
  ];
}

afterAll(() => rmSync(sandbox, { recursive: true, force: true }));

describe("production migration evidence CLI", () => {
  it("accepts a hash-pinned document bound to the exact commit", () => {
    const artifact = writeFixture("accepted.json", fixture());
    const result = run(args(artifact.path, artifact.sha256));

    expect(result.status).toBe(0);
    expect(output(result)).toEqual({ ready: true, issues: [] });
  });

  it("reports argument and unreadable-file failures without echoing inputs", () => {
    const invalidArguments = run(["--file", secret]);
    expect(invalidArguments.status).toBe(0);
    expect(output(invalidArguments)).toEqual({
      ready: false,
      issues: ["production_migration_evidence_cli_arguments_invalid"],
    });

    const missing = run(args(resolve(sandbox, secret), "a".repeat(64)));
    expect(missing.status).toBe(0);
    expect(output(missing).issues).toEqual([
      "production_migration_evidence_file_unreadable",
    ]);
  });

  it.each(["A".repeat(64), "a".repeat(63), "g".repeat(64)])(
    "rejects a non-lowercase-64 SHA-256 value",
    expectedSha256 => {
      const artifact = writeFixture(`sha-${expectedSha256.length}.json`, fixture());
      expect(output(run(args(artifact.path, expectedSha256))).issues).toEqual([
        "production_migration_evidence_sha256_invalid",
      ]);
    },
  );

  it("rejects hash mismatch before parsing JSON", () => {
    const artifact = writeFixture("hash-mismatch.json", secret);
    const result = run(args(artifact.path, "b".repeat(64)));
    expect(output(result).issues).toEqual([
      "production_migration_evidence_sha256_mismatch",
    ]);
  });

  it("rejects hash-pinned invalid JSON with a fixed issue", () => {
    const artifact = writeFixture("invalid.json", `{\"secret\":\"${secret}\"`);
    expect(output(run(args(artifact.path, artifact.sha256))).issues).toEqual([
      "production_migration_evidence_json_invalid",
    ]);
  });

  it("returns validator issue codes without document values", () => {
    const artifact = writeFixture("rejected.json", fixture({
      status: "pending",
      rollback_owner: ` ${secret}`,
    }));
    const result = run(args(artifact.path, artifact.sha256));
    expect(output(result)).toEqual({
      ready: false,
      issues: [
        "production_migration_evidence_status_invalid",
        "production_migration_evidence_text_invalid",
      ],
    });
  });

  it("rejects a valid document bound to a different commit", () => {
    const artifact = writeFixture("commit-mismatch.json", fixture());
    expect(output(run(args(artifact.path, artifact.sha256, "b".repeat(40)))).issues)
      .toEqual(["production_migration_evidence_commit_mismatch"]);
  });

  it("keeps advisory rejection at zero but blocks strict rejection", () => {
    const artifact = writeFixture("strict.json", fixture({ status: "pending" }));
    const advisory = run(args(artifact.path, artifact.sha256));
    const strict = run([...args(artifact.path, artifact.sha256), "--require-accepted"]);

    expect(advisory.status).toBe(0);
    expect(output(advisory).ready).toBe(false);
    expect(strict.status).toBe(1);
    expect(output(strict).ready).toBe(false);
  });
});
