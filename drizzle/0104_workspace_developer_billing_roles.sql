-- Expand the persisted workspace role constraints for the approved v1
-- developer/billing roles. This preserves every existing membership and
-- invitation row and performs no backfill.

ALTER TABLE "workspace_member"
  DROP CONSTRAINT IF EXISTS "workspace_member_role_check";
ALTER TABLE "workspace_member"
  ADD CONSTRAINT "workspace_member_role_check"
  CHECK ("role" IN ('owner', 'admin', 'member', 'viewer', 'developer', 'billing'));

ALTER TABLE "workspace_invite"
  DROP CONSTRAINT IF EXISTS "workspace_invite_role_check";
ALTER TABLE "workspace_invite"
  ADD CONSTRAINT "workspace_invite_role_check"
  CHECK ("role" IN ('admin', 'member', 'viewer', 'developer', 'billing'));
