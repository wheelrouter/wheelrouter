CREATE TABLE IF NOT EXISTS "generation_content" (
  "generation_id" text PRIMARY KEY REFERENCES "usage_event"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "api_key_id" text REFERENCES "api_key"("id") ON DELETE SET NULL,
  "input_json" text NOT NULL,
  "output_json" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "expires_at" timestamp
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "generation_content_user_id_idx" ON "generation_content" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "generation_content_api_key_id_idx" ON "generation_content" ("api_key_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "generation_content_expires_at_idx" ON "generation_content" ("expires_at");
