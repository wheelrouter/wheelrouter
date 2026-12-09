CREATE TABLE IF NOT EXISTS "preset_audit_event" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "actor_api_key_id" text REFERENCES "api_key"("id") ON DELETE set null,
  "preset_id" text REFERENCES "preset"("id") ON DELETE set null,
  "preset_version_id" text REFERENCES "preset_version"("id") ON DELETE set null,
  "action" text NOT NULL,
  "metadata" text,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "preset_audit_event_user_id_idx" ON "preset_audit_event" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "preset_audit_event_preset_id_idx" ON "preset_audit_event" ("preset_id");
