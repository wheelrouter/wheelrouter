-- Expand only. NULL remains the default-account scope so historical rows keep
-- their only provable owner. They are never guessed into an explicit workspace.
ALTER TABLE public."chat_room"
  ADD COLUMN "workspace_id" text;
--> statement-breakpoint
ALTER TABLE public."chat_room"
  ADD COLUMN "deleted_at" timestamp;
--> statement-breakpoint
ALTER TABLE public."chat_room"
  ADD CONSTRAINT "chat_room_workspace_id_workspace_id_fk"
  FOREIGN KEY ("workspace_id") REFERENCES public."workspace"("id")
  ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE public."chat_room"
  ADD CONSTRAINT "chat_room_workspace_id_nonblank_check"
  CHECK ("workspace_id" IS NULL OR length(btrim("workspace_id")) > 0);
--> statement-breakpoint
CREATE INDEX "chat_room_user_workspace_updated_idx"
  ON public."chat_room" ("user_id", "workspace_id", "updated_at");
