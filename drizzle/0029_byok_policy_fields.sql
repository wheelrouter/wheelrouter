ALTER TABLE "provider_credential" ADD COLUMN "allowed_api_key_hashes" text;--> statement-breakpoint
ALTER TABLE "provider_credential" ADD COLUMN "allowed_models" text;--> statement-breakpoint
ALTER TABLE "provider_credential" ADD COLUMN "allowed_user_ids" text;--> statement-breakpoint
ALTER TABLE "provider_credential" ADD COLUMN "disabled_at" timestamp;--> statement-breakpoint
ALTER TABLE "provider_credential" ADD COLUMN "is_fallback" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "provider_credential" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "provider_credential" ADD COLUMN "workspace_id" text;--> statement-breakpoint
CREATE INDEX "provider_credential_disabled_at_idx" ON "provider_credential" USING btree ("disabled_at");--> statement-breakpoint
CREATE INDEX "provider_credential_workspace_id_idx" ON "provider_credential" USING btree ("workspace_id");
