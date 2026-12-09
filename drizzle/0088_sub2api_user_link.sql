-- Explicit one-to-one bridge between an authenticated Better Auth user and an
-- authenticated sub2api principal. Email is audit context, not link authority.
CREATE TABLE IF NOT EXISTS "sub2api_user_link" (
  "id" text PRIMARY KEY NOT NULL,
  "local_user_id" text NOT NULL,
  "core_user_id" bigint NOT NULL,
  "core_email_snapshot" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_verified_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sub2api_user_link_core_user_positive" CHECK ("core_user_id" > 0),
  CONSTRAINT "sub2api_user_link_local_user_fk"
    FOREIGN KEY ("local_user_id") REFERENCES "public"."user"("id")
    ON DELETE cascade ON UPDATE no action
);

CREATE UNIQUE INDEX IF NOT EXISTS "sub2api_user_link_local_user_unique"
  ON "sub2api_user_link" USING btree ("local_user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "sub2api_user_link_core_user_unique"
  ON "sub2api_user_link" USING btree ("core_user_id");
