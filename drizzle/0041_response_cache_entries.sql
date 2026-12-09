CREATE TABLE IF NOT EXISTS "response_cache_entry" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "cache_key_hash" text NOT NULL,
  "prompt_cache_key" text NOT NULL,
  "model" text NOT NULL,
  "provider" text NOT NULL,
  "response_json" text NOT NULL,
  "source_generation_id" text REFERENCES "usage_event"("id") ON DELETE SET NULL,
  "hit_count" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  "expires_at" timestamp NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "response_cache_entry_user_id_idx" ON "response_cache_entry" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "response_cache_entry_expires_at_idx" ON "response_cache_entry" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "response_cache_entry_key_hash_unique" ON "response_cache_entry" USING btree ("cache_key_hash");
