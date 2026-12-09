-- Append-only terminal delivery outcomes for operational history. Destination,
-- user, and workspace removal cascades their scoped event history.
CREATE UNIQUE INDEX IF NOT EXISTS "observability_destination_id_user_workspace_unique"
  ON "observability_destination" USING btree ("id", "user_id", "workspace_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "observability_destination_id_workspace_unique"
  ON "observability_destination" USING btree ("id", "workspace_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "observability_delivery_event" (
  "id" text PRIMARY KEY NOT NULL,
  "destination_id" text NOT NULL,
  "user_id" text NOT NULL,
  "workspace_id" text NOT NULL,
  "status" text NOT NULL,
  "error_code" text,
  "attempt_count" integer NOT NULL,
  "occurred_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "observability_delivery_event_destination_scope_fk"
    FOREIGN KEY ("destination_id", "user_id", "workspace_id")
    REFERENCES "public"."observability_destination"("id", "user_id", "workspace_id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "observability_delivery_event_status_check"
    CHECK ("status" IN ('delivered', 'failed')),
  CONSTRAINT "observability_delivery_event_error_code_check"
    CHECK ("error_code" IS NULL OR "error_code" IN ('timeout', 'rejected', 'network', 'unknown')),
  CONSTRAINT "observability_delivery_event_attempt_count_check"
    CHECK ("attempt_count" BETWEEN 1 AND 3)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "observability_delivery_event_destination_occurred_idx"
  ON "observability_delivery_event" USING btree ("destination_id", "occurred_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "observability_delivery_event_user_workspace_occurred_idx"
  ON "observability_delivery_event" USING btree ("user_id", "workspace_id", "occurred_at");
