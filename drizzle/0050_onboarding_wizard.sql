CREATE TABLE IF NOT EXISTS "user_onboarding" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "account_type" text,
  "current_step" integer DEFAULT 1 NOT NULL,
  "onboarding_key_id" text,
  "survey_source" text,
  "completed_at" timestamp,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "user_onboarding_user_id_unique" UNIQUE ("user_id"),
  CONSTRAINT "user_onboarding_user_id_user_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."user"("id")
    ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_onboarding_user_id_idx" ON "user_onboarding" ("user_id");
