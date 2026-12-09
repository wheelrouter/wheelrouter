ALTER TABLE "chat_runtime_setting"
  ADD COLUMN IF NOT EXISTS "enabled_server_tools" jsonb NOT NULL DEFAULT '[]'::jsonb;

UPDATE "chat_runtime_setting"
SET "enabled_server_tools" = '["openrouter:datetime"]'::jsonb
WHERE "datetime_enabled" = true
  AND "enabled_server_tools" = '[]'::jsonb;
