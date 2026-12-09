CREATE TABLE IF NOT EXISTS "support_closeout_log" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "actor_api_key_id" text REFERENCES "api_key"("id") ON DELETE set null,
  "auth_type" text NOT NULL,
  "action_log_id" text NOT NULL REFERENCES "support_action_log"("id") ON DELETE cascade,
  "closeout_action" text NOT NULL,
  "closeout_status" text NOT NULL,
  "close_ticket_allowed" boolean DEFAULT false NOT NULL,
  "applied_status" text NOT NULL,
  "blocked_reasons" text,
  "evidence_hrefs" text,
  "operator_note" text,
  "request_json" text NOT NULL,
  "readiness_json" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "support_closeout_log_user_id_idx"
  ON "support_closeout_log" ("user_id");

CREATE INDEX IF NOT EXISTS "support_closeout_log_action_log_id_idx"
  ON "support_closeout_log" ("action_log_id");

CREATE INDEX IF NOT EXISTS "support_closeout_log_created_at_idx"
  ON "support_closeout_log" ("created_at");

CREATE INDEX IF NOT EXISTS "support_closeout_log_status_idx"
  ON "support_closeout_log" ("applied_status");
