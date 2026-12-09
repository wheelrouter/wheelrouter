ALTER TABLE "api_key_auth_code" ADD COLUMN IF NOT EXISTS "workspace_id" text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "api_key_auth_code_workspace_id_idx" ON "api_key_auth_code" USING btree ("workspace_id");
