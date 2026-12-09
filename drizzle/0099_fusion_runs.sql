CREATE TABLE IF NOT EXISTS "fusion_run" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "workspace_id" text NOT NULL REFERENCES "workspace"("id") ON DELETE CASCADE,
  "prompt" text NOT NULL,
  "selected_models" text NOT NULL,
  "fuser_model" text NOT NULL,
  "preset" text NOT NULL,
  "candidates_json" text NOT NULL,
  "fused_json" text NOT NULL,
  "degradation_reason" text,
  "status" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fusion_run_user_workspace_updated_at_idx"
  ON "fusion_run" USING btree ("user_id", "workspace_id", "updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fusion_run_workspace_status_idx"
  ON "fusion_run" USING btree ("workspace_id", "status");
