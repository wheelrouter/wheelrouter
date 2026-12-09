CREATE TABLE IF NOT EXISTS "user_preference" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "analytics_cookies" boolean DEFAULT false NOT NULL,
  "low_balance_alerts" boolean DEFAULT false NOT NULL,
  "chat_completion_notifications" boolean DEFAULT false NOT NULL,
  "date_format" text DEFAULT 'default' NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "user_preference_user_id_unique" UNIQUE ("user_id"),
  CONSTRAINT "user_preference_user_id_user_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."user"("id")
    ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_preference_user_id_idx" ON "user_preference" ("user_id");
