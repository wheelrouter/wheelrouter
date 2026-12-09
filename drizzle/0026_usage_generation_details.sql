ALTER TABLE "usage_event" ADD COLUMN IF NOT EXISTS "finish_reason" text;
ALTER TABLE "usage_event" ADD COLUMN IF NOT EXISTS "streamed" boolean NOT NULL DEFAULT false;
