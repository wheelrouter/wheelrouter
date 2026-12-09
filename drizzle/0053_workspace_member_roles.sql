-- Workspace member role model (owner / admin / member) + invite-by-email.
--
-- The `role` column already exists on workspace_member (text, default
-- 'member'). This migration (1) backfills the workspace owner's membership row
-- to the 'owner' role so server-side enforcement can recognize the implicit
-- admin, (2) adds a CHECK constraint pinning roles to the supported set, and
-- (3) creates the workspace_invite table that backs pending invite-by-email
-- with a shareable accept token (no email dependency is added).

UPDATE "workspace_member" AS m
SET "role" = 'owner'
FROM "workspace" AS w
WHERE m."workspace_id" = w."id"
  AND m."user_id" = w."user_id"
  AND m."role" <> 'owner';
--> statement-breakpoint
ALTER TABLE "workspace_member"
  ADD CONSTRAINT "workspace_member_role_check"
  CHECK ("role" IN ('owner', 'admin', 'member'));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workspace_invite" (
  "id" text PRIMARY KEY NOT NULL,
  "workspace_id" text NOT NULL,
  "email" text NOT NULL,
  "role" text DEFAULT 'member' NOT NULL,
  "token" text NOT NULL,
  "invited_by" text NOT NULL,
  "accepted_at" timestamp,
  "accepted_by_user_id" text,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "workspace_invite_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "workspace_invite_role_check" CHECK ("role" IN ('admin', 'member'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workspace_invite_workspace_id_idx" ON "workspace_invite" USING btree ("workspace_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_invite_token_unique" ON "workspace_invite" USING btree ("token");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_invite_workspace_email_unique" ON "workspace_invite" USING btree ("workspace_id","email");
