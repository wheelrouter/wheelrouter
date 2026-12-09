CREATE TABLE IF NOT EXISTS "chat_room" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "title" text NOT NULL,
  "model_ids" text NOT NULL,
  "messages_json" text DEFAULT '[]' NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "chat_room_user_id_user_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."user"("id")
    ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_room_user_id_idx" ON "chat_room" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_room_updated_at_idx" ON "chat_room" ("updated_at");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "chat_room_user_room_unique" ON "chat_room" ("user_id","id");
