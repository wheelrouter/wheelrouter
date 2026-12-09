import { describe, expect, it } from "vitest";

import {
  findDestructiveMigrationOperations,
  inspectMigrationRunnerRegistration,
} from "../../scripts/check-observability-delivery-events-schema-contract";

describe("observability delivery events migration safety", () => {
  it.each([
    ["DROP TABLE business_data;", "DROP"],
    ["ALTER TABLE business_data DROP COLUMN payload;", "DROP"],
    ["TRUNCATE TABLE business_data;", "TRUNCATE"],
    ["DELETE FROM business_data;", "DELETE"],
    ["UPDATE business_data SET payload = NULL;", "UPDATE"],
    [
      "WITH affected AS (SELECT id FROM business_data) UPDATE business_data SET payload = NULL;",
      "UPDATE",
    ],
  ])("rejects destructive SQL: %s", (sql, operation) => {
    expect(findDestructiveMigrationOperations(sql)).toContain(operation);
  });

  it("ignores comments, quoted values, identifiers, and foreign-key actions", () => {
    const sql = `
      -- DROP TABLE business_data;
      CREATE TABLE IF NOT EXISTS "update" (
        "id" text PRIMARY KEY,
        "note" text DEFAULT 'DELETE FROM business_data',
        CONSTRAINT "safe_fk" FOREIGN KEY ("id") REFERENCES "parent" ("id")
          ON DELETE CASCADE ON UPDATE NO ACTION
      );
      /* TRUNCATE TABLE business_data; */
    `;

    expect(findDestructiveMigrationOperations(sql)).toEqual([]);
  });
});

describe("observability delivery events migration registration", () => {
  const previous = "0100_provider_channel_billing_attribution.sql";
  const target = "0101_observability_delivery_events.sql";
  const next = "0102_observability_destination_audit_events.sql";

  it("accepts one target registration between its adjacent migrations", () => {
    expect(
      inspectMigrationRunnerRegistration(
        `const files = ["${previous}", "${target}", "${next}"]`,
        target,
        previous,
        next,
      ),
    ).toEqual({
      afterPrevious: true,
      beforeNext: true,
      nextOccurrences: 1,
      occurrences: 1,
      previousOccurrences: 1,
    });
  });

  it.each([
    [`const files = ["${previous}", "${next}"]`, "missing target"],
    [
      `const files = ["${previous}", "${target}", "${target}", "${next}"]`,
      "duplicate target",
    ],
    [
      `const files = ["${previous}", "0099_unrelated.sql", "${target}", "${next}"]`,
      "wrong predecessor",
    ],
    [
      `const files = ["${previous}", "${target}", "0099_unrelated.sql", "${next}"]`,
      "wrong successor",
    ],
    [
      `const files = ["${previous}", "${previous}", "${target}", "${next}"]`,
      "duplicate predecessor",
    ],
    [
      `const files = ["${previous}", "${target}", "${next}", "${next}"]`,
      "duplicate successor",
    ],
  ])("rejects %s (%s)", (source) => {
    const registration = inspectMigrationRunnerRegistration(
      source,
      target,
      previous,
      next,
    );
    expect(registration.afterPrevious && registration.beforeNext).toBe(false);
  });
});
