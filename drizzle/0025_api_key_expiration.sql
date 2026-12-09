ALTER TABLE "api_key" ADD COLUMN IF NOT EXISTS "expires_at" timestamp;
CREATE INDEX IF NOT EXISTS "api_key_expires_at_idx" ON "api_key" ("expires_at");
