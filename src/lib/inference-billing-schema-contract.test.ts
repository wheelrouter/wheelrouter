import { describe, expect, it } from "vitest";

import { findDestructiveMigrationOperations } from "../../scripts/check-inference-billing-schema-contract";

describe("provider channel billing attribution migration safety contract", () => {
  it.each([
    ["DROP TABLE inference_billing_attempt", "DROP"],
    ["TRUNCATE TABLE usage_event", "TRUNCATE"],
    ["DELETE FROM usage_event", "DELETE"],
    [
      "WITH stale AS (SELECT id FROM usage_event) DELETE FROM usage_event",
      "DELETE",
    ],
    ["UPDATE usage_event SET inference_billing_attempt_id = NULL", "UPDATE"],
    [
      "WITH stale AS (SELECT id FROM usage_event) UPDATE usage_event SET id = id",
      "UPDATE",
    ],
  ])("rejects %s", (sql, operation) => {
    expect(findDestructiveMigrationOperations(sql)).toContain(operation);
  });

  it("preserves expand-only SQL and ignores quoted text and FK actions", () => {
    expect(
      findDestructiveMigrationOperations(`
        -- DROP TABLE usage_event;
        ALTER TABLE public."inference_billing_attempt"
          ADD COLUMN "update" text DEFAULT 'DELETE FROM usage_event';
        ALTER TABLE public."usage_event"
          ADD CONSTRAINT "usage_event_attempt_fk"
          FOREIGN KEY ("inference_billing_attempt_id")
          REFERENCES public."inference_billing_attempt" ("id")
          ON DELETE RESTRICT ON UPDATE NO ACTION;
        CREATE INDEX "usage_event_attempt_idx"
          ON public."usage_event" ("inference_billing_attempt_id");
      `),
    ).toEqual([]);
  });

  it("does not let comment-looking text hide a later destructive statement", () => {
    expect(
      findDestructiveMigrationOperations(
        "ALTER TABLE usage_event ADD COLUMN note text DEFAULT '-- safe'; DROP TABLE usage_event;",
      ),
    ).toEqual(["DROP"]);
  });
});
