-- Streaming-aware response cache. JSON entries keep using "response_json";
-- streaming entries store the assembled SSE body in "body_text" and the
-- original upstream content-type so a cache hit can be re-emitted as a stream.
ALTER TABLE "response_cache_entry" ADD COLUMN "body_text" text;
ALTER TABLE "response_cache_entry" ADD COLUMN "content_type" text;
ALTER TABLE "response_cache_entry" ADD COLUMN "is_streaming" boolean NOT NULL DEFAULT false;

-- Eviction support: index hot columns used to enforce the per-user size bound
-- (LRU by last access) without a full table scan.
CREATE INDEX IF NOT EXISTS "response_cache_entry_user_updated_idx"
  ON "response_cache_entry" ("user_id", "updated_at");
