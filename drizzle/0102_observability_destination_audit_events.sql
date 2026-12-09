-- Append-only destination lifecycle actions. This expand-only migration adds
-- no mutable payload, endpoint, header, secret, model, or raw-error columns.
CREATE TABLE IF NOT EXISTS "observability_destination_audit_event" (
  "id" text PRIMARY KEY NOT NULL,
  "workspace_id" text NOT NULL,
  "destination_id" text NOT NULL,
  "actor_user_id" text,
  "action" text NOT NULL,
  "occurred_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "observability_destination_audit_event_destination_scope_fk"
    FOREIGN KEY ("destination_id", "workspace_id")
    REFERENCES "public"."observability_destination"("id", "workspace_id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "observability_destination_audit_event_actor_user_id_user_id_fk"
    FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action,
  CONSTRAINT "observability_destination_audit_action_check"
    CHECK ("action" IN ('created', 'enabled', 'disabled', 'deleted'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "observability_destination_audit_destination_occurred_idx"
  ON "observability_destination_audit_event" USING btree ("destination_id", "occurred_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "observability_destination_audit_workspace_occurred_idx"
  ON "observability_destination_audit_event" USING btree ("workspace_id", "occurred_at");
