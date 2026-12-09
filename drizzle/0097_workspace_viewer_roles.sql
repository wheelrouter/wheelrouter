-- Expand the persisted workspace role constraints to match the existing
-- owner/admin/member/viewer application contract. This does not rewrite any
-- membership or invitation rows.

ALTER TABLE "workspace_member"
  DROP CONSTRAINT IF EXISTS "workspace_member_role_check";
ALTER TABLE "workspace_member"
  ADD CONSTRAINT "workspace_member_role_check"
  CHECK ("role" IN ('owner', 'admin', 'member', 'viewer'));

ALTER TABLE "workspace_invite"
  DROP CONSTRAINT IF EXISTS "workspace_invite_role_check";
ALTER TABLE "workspace_invite"
  ADD CONSTRAINT "workspace_invite_role_check"
  CHECK ("role" IN ('admin', 'member', 'viewer'));
