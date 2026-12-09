CREATE TABLE IF NOT EXISTS "guardrail" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "workspace_id" text NOT NULL REFERENCES "workspace"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "description" text,
  "allowed_models" text,
  "ignored_models" text,
  "allowed_providers" text,
  "ignored_providers" text,
  "limit_micro_usd" integer,
  "reset_interval" text,
  "enforce_zdr_anthropic" boolean,
  "enforce_zdr_google" boolean,
  "enforce_zdr_openai" boolean,
  "enforce_zdr_other" boolean,
  "content_filters" text,
  "content_filter_builtins" text,
  "deleted_at" timestamp,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp
);

CREATE INDEX IF NOT EXISTS "guardrail_user_id_idx" ON "guardrail" ("user_id");
CREATE INDEX IF NOT EXISTS "guardrail_workspace_id_idx" ON "guardrail" ("workspace_id");

CREATE TABLE IF NOT EXISTS "guardrail_key_assignment" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "guardrail_id" text NOT NULL REFERENCES "guardrail"("id") ON DELETE cascade,
  "key_hash" text NOT NULL,
  "assigned_by" text,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "guardrail_key_assignment_user_id_idx" ON "guardrail_key_assignment" ("user_id");
CREATE INDEX IF NOT EXISTS "guardrail_key_assignment_guardrail_id_idx" ON "guardrail_key_assignment" ("guardrail_id");
CREATE UNIQUE INDEX IF NOT EXISTS "guardrail_key_assignment_unique" ON "guardrail_key_assignment" ("guardrail_id", "key_hash");

CREATE TABLE IF NOT EXISTS "guardrail_member_assignment" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "guardrail_id" text NOT NULL REFERENCES "guardrail"("id") ON DELETE cascade,
  "member_user_id" text NOT NULL,
  "assigned_by" text,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "guardrail_member_assignment_user_id_idx" ON "guardrail_member_assignment" ("user_id");
CREATE INDEX IF NOT EXISTS "guardrail_member_assignment_guardrail_id_idx" ON "guardrail_member_assignment" ("guardrail_id");
CREATE UNIQUE INDEX IF NOT EXISTS "guardrail_member_assignment_unique" ON "guardrail_member_assignment" ("guardrail_id", "member_user_id");
