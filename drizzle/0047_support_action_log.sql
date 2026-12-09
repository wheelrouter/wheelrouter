CREATE TABLE IF NOT EXISTS "support_action_log" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "actor_api_key_id" text REFERENCES "api_key"("id") ON DELETE set null,
  "auth_type" text NOT NULL,
  "category" text NOT NULL,
  "severity" text NOT NULL,
  "support_action" text,
  "action" text NOT NULL,
  "apply_status" text NOT NULL,
  "dry_run" boolean DEFAULT true NOT NULL,
  "request_item_rank" integer NOT NULL,
  "queue_name" text NOT NULL,
  "operator_note" text,
  "evidence_hrefs" text,
  "required_evidence_hrefs" text,
  "missing_required_evidence_hrefs" text,
  "audit_verification_href" text,
  "audit_verification_status" text NOT NULL,
  "receipt_json" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "support_action_log_user_id_idx" ON "support_action_log" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "support_action_log_created_at_idx" ON "support_action_log" ("created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "support_action_log_support_action_idx" ON "support_action_log" ("support_action");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "support_action_log_apply_status_idx" ON "support_action_log" ("apply_status");
