ALTER TABLE public."api_key"
  ADD COLUMN "creator_user_id" text;
--> statement-breakpoint
UPDATE public."api_key"
  SET "creator_user_id" = "user_id"
  WHERE "creator_user_id" IS NULL;
--> statement-breakpoint
ALTER TABLE public."api_key"
  ADD CONSTRAINT "api_key_creator_user_id_user_id_fk"
  FOREIGN KEY ("creator_user_id")
  REFERENCES public."user"("id")
  ON DELETE SET NULL
  NOT VALID;
--> statement-breakpoint
ALTER TABLE public."api_key"
  VALIDATE CONSTRAINT "api_key_creator_user_id_user_id_fk";
