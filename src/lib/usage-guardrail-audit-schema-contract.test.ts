import { describe, expect, it } from "vitest";

import {
  findForbiddenAuditFields,
  findNonExpandOnlyStatements,
  inspectMigrationRunnerRegistration,
} from "../../scripts/check-usage-guardrail-audit-schema-contract";

describe("usage guardrail audit migration safety", () => {
  it("accepts only additive count columns and checks", () => {
    expect(
      findNonExpandOnlyStatements(`
        ALTER TABLE public."usage_event"
          ADD COLUMN "guardrail_flag_count" integer DEFAULT 0 NOT NULL,
          ADD COLUMN "guardrail_redaction_count" integer DEFAULT 0 NOT NULL;
        ALTER TABLE public."usage_event"
          ADD CONSTRAINT "usage_event_guardrail_flag_count_check"
          CHECK ("guardrail_flag_count" >= 0);
      `),
    ).toEqual([]);
  });

  it.each([
    'ALTER TABLE public."usage_event" DROP COLUMN "prompt";',
    'ALTER TABLE public."usage_event" ALTER COLUMN "error_message" SET NOT NULL;',
    'UPDATE public."usage_event" SET "guardrail_flag_count" = 0;',
    'DELETE FROM public."usage_event";',
    'CREATE TRIGGER "capture_payload" BEFORE INSERT ON public."usage_event";',
  ])("rejects non-expand-only SQL: %s", (sql) => {
    expect(findNonExpandOnlyStatements(sql)).toEqual([sql.slice(0, -1)]);
  });
});

describe("usage guardrail audit shape", () => {
  it("accepts aggregate-only count fields", () => {
    expect(
      findForbiddenAuditFields([
        "guardrail_flag_count",
        "guardrail_redaction_count",
      ]),
    ).toEqual([]);
  });

  it("rejects payload, rule, match, and error field names", () => {
    expect(
      findForbiddenAuditFields([
        "guardrail_payload",
        "guardrail_rule_id",
        "raw_match",
        "guardrail_error",
      ]),
    ).toEqual([
      "guardrail_error",
      "guardrail_payload",
      "guardrail_rule_id",
      "raw_match",
    ]);
  });
});

describe("usage guardrail audit migration registration", () => {
  const previous = "0102_observability_destination_audit_events.sql";
  const target = "0103_usage_guardrail_audit_counts.sql";

  it("accepts one target immediately after 0102", () => {
    expect(
      inspectMigrationRunnerRegistration(
        `const files = ["${previous}", "${target}"]`,
        target,
        previous,
      ),
    ).toEqual({
      immediatelyAfterPrevious: true,
      occurrences: 1,
      previousOccurrences: 1,
    });
  });

  it.each([
    `const files = ["${previous}"]`,
    `const files = ["${previous}", "${target}", "${target}"]`,
    `const files = ["${previous}", "0102_unrelated.sql", "${target}"]`,
    `const files = ["${previous}", "${previous}", "${target}"]`,
  ])("rejects missing, duplicated, or misordered registration: %s", (source) => {
    expect(
      inspectMigrationRunnerRegistration(source, target, previous)
        .immediatelyAfterPrevious,
    ).toBe(false);
  });
});
