import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { validateProductionMigrationEvidence } from "../src/lib/production-migration-evidence";

const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const COMMIT_PATTERN = /^[0-9a-f]{40}$/;

const ISSUE = Object.freeze({
  argumentsInvalid: "production_migration_evidence_cli_arguments_invalid",
  fileUnreadable: "production_migration_evidence_file_unreadable",
  sha256Invalid: "production_migration_evidence_sha256_invalid",
  sha256Mismatch: "production_migration_evidence_sha256_mismatch",
  jsonInvalid: "production_migration_evidence_json_invalid",
  commitMismatch: "production_migration_evidence_commit_mismatch",
  checkFailed: "production_migration_evidence_check_failed",
} as const);

type Arguments = Readonly<{
  file: string;
  expectedSha256: string;
  expectedCommit: string;
  requireAccepted: boolean;
}>;

function parseArguments(argv: readonly string[]): Arguments | null {
  let file: string | null = null;
  let expectedSha256: string | null = null;
  let expectedCommit: string | null = null;
  let requireAccepted = false;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--require-accepted" && !requireAccepted) {
      requireAccepted = true;
      continue;
    }

    const value = argv[index + 1];
    if (typeof value !== "string" || value.startsWith("--")) return null;
    if (argument === "--file" && file === null) file = value;
    else if (argument === "--expected-sha256" && expectedSha256 === null) {
      expectedSha256 = value;
    } else if (argument === "--expected-commit" && expectedCommit === null) {
      expectedCommit = value;
    } else return null;
    index += 1;
  }

  if (!file || !expectedSha256 || !expectedCommit) return null;
  return Object.freeze({ file, expectedSha256, expectedCommit, requireAccepted });
}

function emit(ready: boolean, issues: readonly string[], strict: boolean): void {
  process.stdout.write(`${JSON.stringify({ ready, issues })}\n`);
  if (strict && !ready) process.exitCode = 1;
}

const strictRequested = process.argv.slice(2).includes("--require-accepted");

try {
  const options = parseArguments(process.argv.slice(2));
  if (!options) {
    emit(false, [ISSUE.argumentsInvalid], strictRequested);
  } else if (!SHA256_PATTERN.test(options.expectedSha256)) {
    emit(false, [ISSUE.sha256Invalid], options.requireAccepted);
  } else if (!COMMIT_PATTERN.test(options.expectedCommit)) {
    emit(false, [ISSUE.argumentsInvalid], options.requireAccepted);
  } else {
    let contents: Buffer | null = null;
    try {
      contents = readFileSync(options.file);
    } catch {
      // Paths and filesystem diagnostics are intentionally not exposed.
    }

    if (!contents) {
      emit(false, [ISSUE.fileUnreadable], options.requireAccepted);
    } else {
      const actualSha256 = createHash("sha256").update(contents).digest("hex");
      if (actualSha256 !== options.expectedSha256) {
        emit(false, [ISSUE.sha256Mismatch], options.requireAccepted);
      } else {
        let document: unknown;
        try {
          document = JSON.parse(contents.toString("utf8")) as unknown;
        } catch {
          emit(false, [ISSUE.jsonInvalid], options.requireAccepted);
          document = undefined;
        }

        if (document !== undefined) {
          const validation = validateProductionMigrationEvidence(document);
          const issues: string[] = validation.issues.map(issue => issue.code);
          if (validation.accepted) {
            const record = document as Record<string, unknown>;
            if (record.application_commit !== options.expectedCommit) {
              issues.push(ISSUE.commitMismatch);
            }
          }
          emit(issues.length === 0, issues, options.requireAccepted);
        }
      }
    }
  }
} catch {
  emit(false, [ISSUE.checkFailed], strictRequested);
}
