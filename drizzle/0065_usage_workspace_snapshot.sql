ALTER TABLE public."usage_event"
  ADD COLUMN "workspace_id" text;
--> statement-breakpoint
UPDATE public."usage_event" AS usage
  SET "workspace_id" = key."workspace_id"
  FROM public."api_key" AS key
  WHERE usage."api_key_id" = key."id"
    AND usage."user_id" = key."user_id"
    AND usage."workspace_id" IS NULL;
--> statement-breakpoint
CREATE INDEX "usage_event_user_workspace_created_idx"
  ON public."usage_event" ("user_id", "workspace_id", "created_at");
