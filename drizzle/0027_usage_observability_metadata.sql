ALTER TABLE "usage_event" ADD COLUMN IF NOT EXISTS "trace_id" text;
ALTER TABLE "usage_event" ADD COLUMN IF NOT EXISTS "trace_name" text;
ALTER TABLE "usage_event" ADD COLUMN IF NOT EXISTS "span_name" text;
ALTER TABLE "usage_event" ADD COLUMN IF NOT EXISTS "generation_name" text;
ALTER TABLE "usage_event" ADD COLUMN IF NOT EXISTS "parent_span_id" text;
ALTER TABLE "usage_event" ADD COLUMN IF NOT EXISTS "session_id" text;
CREATE INDEX IF NOT EXISTS "usage_event_trace_id_idx" ON "usage_event" ("trace_id");
CREATE INDEX IF NOT EXISTS "usage_event_session_id_idx" ON "usage_event" ("session_id");
