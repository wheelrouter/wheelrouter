CREATE TABLE IF NOT EXISTS "chat_runtime_setting" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text REFERENCES "user"("id") ON DELETE CASCADE,
  "workspace_id" text REFERENCES "workspace"("id") ON DELETE CASCADE,
  "datetime_enabled" boolean NOT NULL DEFAULT false,
  "memory_enabled" boolean NOT NULL DEFAULT true,
  "memory_max_messages" integer NOT NULL DEFAULT 8,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "chat_runtime_setting_single_scope_check" CHECK (
    ("user_id" IS NOT NULL AND "workspace_id" IS NULL)
    OR ("user_id" IS NULL AND "workspace_id" IS NOT NULL)
  ),
  CONSTRAINT "chat_runtime_setting_memory_max_messages_check" CHECK (
    "memory_max_messages" BETWEEN 1 AND 80
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS "chat_runtime_setting_user_unique"
  ON "chat_runtime_setting" ("user_id")
  WHERE "user_id" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "chat_runtime_setting_workspace_unique"
  ON "chat_runtime_setting" ("workspace_id")
  WHERE "workspace_id" IS NOT NULL;
