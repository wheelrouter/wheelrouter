ALTER TABLE "usage_event" ADD COLUMN IF NOT EXISTS "api_type" text DEFAULT 'completions' NOT NULL;
