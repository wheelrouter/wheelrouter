ALTER TABLE "api_key" ADD COLUMN IF NOT EXISTS "workspace_id" text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "api_key_workspace_id_idx" ON "api_key" USING btree ("workspace_id");
