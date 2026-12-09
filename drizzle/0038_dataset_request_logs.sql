CREATE TABLE IF NOT EXISTS "dataset_request_log" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL REFERENCES "public"."user"("id") ON DELETE CASCADE,
  "api_key_id" text REFERENCES "public"."api_key"("id") ON DELETE SET NULL,
  "dataset" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "dataset_request_log_user_created_idx"
  ON "dataset_request_log" USING btree ("user_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "dataset_request_log_api_key_created_idx"
  ON "dataset_request_log" USING btree ("api_key_id", "created_at");
