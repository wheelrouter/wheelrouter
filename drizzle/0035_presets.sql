CREATE TABLE IF NOT EXISTS "preset" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "workspace_id" text NOT NULL REFERENCES "workspace"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "description" text,
  "status" text DEFAULT 'active' NOT NULL,
  "designated_version_id" text,
  "status_updated_at" timestamp,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "preset_user_id_idx" ON "preset" ("user_id");
CREATE INDEX IF NOT EXISTS "preset_workspace_id_idx" ON "preset" ("workspace_id");
CREATE UNIQUE INDEX IF NOT EXISTS "preset_user_slug_unique" ON "preset" ("user_id", "slug");

CREATE TABLE IF NOT EXISTS "preset_version" (
  "id" text PRIMARY KEY NOT NULL,
  "preset_id" text NOT NULL REFERENCES "preset"("id") ON DELETE cascade,
  "creator_id" text REFERENCES "user"("id") ON DELETE set null,
  "version" integer NOT NULL,
  "system_prompt" text,
  "config" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "preset_version_preset_id_idx" ON "preset_version" ("preset_id");
CREATE UNIQUE INDEX IF NOT EXISTS "preset_version_unique" ON "preset_version" ("preset_id", "version");
