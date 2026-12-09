ALTER TABLE "developer_app" ADD COLUMN IF NOT EXISTS "public_opt_in_at" timestamp;
--> statement-breakpoint
ALTER TABLE "developer_app" ALTER COLUMN "is_public" SET DEFAULT false;
--> statement-breakpoint
UPDATE "developer_app"
SET "is_public" = false
WHERE "is_public" = true AND "public_opt_in_at" IS NULL;
