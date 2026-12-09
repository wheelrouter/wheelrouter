ALTER TABLE public."api_key"
  ADD CONSTRAINT "api_key_workspace_id_workspace_id_fk"
  FOREIGN KEY ("workspace_id")
  REFERENCES public."workspace"("id")
  ON DELETE CASCADE
  NOT VALID;
--> statement-breakpoint
UPDATE public."api_key" AS api_key_row
SET
  "revoked_at" = COALESCE(api_key_row."revoked_at", NOW()),
  "workspace_id" = NULL
WHERE api_key_row."workspace_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public."workspace" AS workspace
    WHERE workspace."id" = api_key_row."workspace_id"
  );
--> statement-breakpoint
ALTER TABLE public."api_key"
  VALIDATE CONSTRAINT "api_key_workspace_id_workspace_id_fk";
