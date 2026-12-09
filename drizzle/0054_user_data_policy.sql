CREATE TABLE IF NOT EXISTS "user_data_policy" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "zdr_non_frontier" boolean DEFAULT false NOT NULL,
  "zdr_anthropic" boolean DEFAULT false NOT NULL,
  "zdr_openai" boolean DEFAULT false NOT NULL,
  "zdr_google" boolean DEFAULT false NOT NULL,
  "paid_train" boolean DEFAULT false NOT NULL,
  "free_train" boolean DEFAULT true NOT NULL,
  "free_publish" boolean DEFAULT false NOT NULL,
  "data_discount" boolean DEFAULT false NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "user_data_policy_user_id_unique" UNIQUE ("user_id"),
  CONSTRAINT "user_data_policy_user_id_user_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."user"("id")
    ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_data_policy_user_id_idx" ON "user_data_policy" ("user_id");
