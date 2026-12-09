ALTER TABLE "usage_event" ADD COLUMN IF NOT EXISTS "response_cache_source_id" text REFERENCES "usage_event"("id") ON DELETE SET NULL;
