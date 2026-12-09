ALTER TABLE "user_data_policy"
  ADD COLUMN IF NOT EXISTS "allowed_providers" text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE "user_data_policy"
  ADD COLUMN IF NOT EXISTS "ignored_providers" text NOT NULL DEFAULT '';
