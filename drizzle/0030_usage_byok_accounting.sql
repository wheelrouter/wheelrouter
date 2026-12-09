ALTER TABLE "usage_event" ADD COLUMN IF NOT EXISTS "byok_credential_id" text;--> statement-breakpoint
ALTER TABLE "usage_event" ADD COLUMN IF NOT EXISTS "is_byok" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "usage_event_byok_credential_id_idx" ON "usage_event" USING btree ("byok_credential_id");
