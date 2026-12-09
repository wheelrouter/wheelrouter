import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { createHash, randomUUID } from "node:crypto";
import { Client } from "pg";

import { and, count, eq, inArray } from "drizzle-orm";

import { db } from "../../src/db/index.ts";
import {
  apiKey,
  session,
  user,
  workspace,
  workspaceInvite,
  workspaceMember,
} from "../../src/db/schema.ts";
import {
  cancelWorkspaceInviteForUser,
  getOpenRouterWorkspaceForUser,
  inviteWorkspaceMemberByEmailForUser,
  listOpenRouterWorkspaceInvitesForUser,
  listOpenRouterWorkspacesForUser,
  updateOpenRouterWorkspaceForUser,
  updateOpenRouterWorkspaceMemberRoleForUser,
} from "../../src/lib/workspaces.server.ts";
import { getAuthCookie } from "./auth.ts";
import { createSmokeManagementKeyRecord } from "./api-keys.ts";
import { baseUrl, configureFetchProxy } from "./http.ts";

configureFetchProxy();

type Assertion = { name: string; passed: boolean; value?: unknown };
type Member = { role?: unknown; user_id?: unknown; workspace_id?: unknown };

const emitJson = process.argv.includes("--json");
const assertions: Array<Assertion> = [];
const suffix = randomUUID();
const workspaceSlug = `workspace-members-${suffix.slice(0, 12)}`;
const workspaceName = `Workspace members runtime ${suffix}`;
const memberUserIds = [
  `workspace-member-a-${suffix}`,
  `workspace-member-b-${suffix}`,
];
const pendingInviteEmail = `workspace-pending-${suffix}@example.test`;
const authenticatedMemberEmail =
  `workspace-member-session-${suffix}@example.test`;
const authenticatedMemberKeyName = `Workspace member session key ${suffix}`;
const authenticatedMemberManagementKeyName =
  `Workspace member management key ${suffix}`;
const ownerMemberAttributionKeyName =
  `Workspace owner member-attributed key ${suffix}`;
const ownerNonmemberAttributionKeyName =
  `Workspace owner nonmember-attributed key ${suffix}`;
const creatorAttributionKeyNames = [
  ownerMemberAttributionKeyName,
  ownerNonmemberAttributionKeyName,
];
const adminCreateFirstManagementKeyName =
  `Workspace admin create-first management key ${suffix}`;
const ownerDelegatedAdminManagementKeyName =
  `Workspace owner delegated admin management key ${suffix}`;
const adminDowngradeFirstManagementKeyName =
  `Workspace admin downgrade-first management key ${suffix}`;
const adminUpdateFirstKeyId = `workspace-admin-update-first-${suffix}`;
const adminUpdateFirstKeyHash = createHash("sha256")
  .update(adminUpdateFirstKeyId)
  .digest("hex");
const adminUpdateFirstKeyName = `Workspace admin update-first key ${suffix}`;
const adminDowngradeFirstUpdateKeyId =
  `workspace-admin-downgrade-first-update-${suffix}`;
const adminDowngradeFirstUpdateKeyHash = createHash("sha256")
  .update(adminDowngradeFirstUpdateKeyId)
  .digest("hex");
const adminDowngradeFirstUpdateKeyName =
  `Workspace admin downgrade-first update key ${suffix}`;
const memberCreateFirstRaceKeyName =
  `Workspace member create-first race ${suffix}`;
const memberRemoveFirstRaceKeyName =
  `Workspace member remove-first race ${suffix}`;
const activeKeyId = `workspace-member-key-${suffix}`;
const activePlaintextKey = `sk-agw_${randomUUID().replaceAll("-", "")}`;
const workspaceDeleteBlockerKeyId = `workspace-delete-blocker-${suffix}`;
const workspaceDeleteBlockerPlaintextKey = `sk-agw_${randomUUID().replaceAll("-", "")}`;
const raceKeyId = `workspace-race-key-${suffix}`;
const apiRaceKeyName = `Workspace API race ${suffix}`;
const apiUpdateRaceKeyId = `workspace-api-update-race-key-${suffix}`;
const dashboardUpdateRaceKeyId = `workspace-dashboard-update-race-key-${suffix}`;
const dashboardUpdateRaceKeyHash = `workspace-dashboard-update-race-hash-${suffix}`;
let cookie = "";
let authenticatedMemberCookie = "";
let authenticatedMemberKeyId = "";
let adminCreateFirstManagementKeyId = "";
let memberCreateFirstRaceKeyId = "";
let authenticatedMemberUserId = "";
let ownerUserId = "";
let managementKeyLocator = "";
let managementKey = "";
let workspaceId = "";
let raceWorkspaceId = "";
let apiRaceWorkspaceId = "";
let apiUpdateRaceWorkspaceId = "";
let dashboardUpdateRaceWorkspaceId = "";
let managementKeyDeleteStatus: number | null = null;

try {
  cookie = await getAuthCookie({});
  ownerUserId = await readSessionUserId(cookie);
  authenticatedMemberCookie = await getAuthCookie({
    authEmail: authenticatedMemberEmail,
  });
  authenticatedMemberUserId = await readSessionUserId(
    authenticatedMemberCookie,
  );
  const management = await createSmokeManagementKeyRecord(cookie);
  managementKeyLocator = management.id;
  managementKey = management.plaintextKey;

  const [defaultWorkspace] = await db
    .select({ id: workspace.id })
    .from(workspace)
    .where(
      and(eq(workspace.userId, ownerUserId), eq(workspace.slug, "default")),
    )
    .limit(1);
  if (!defaultWorkspace) throw new Error("default workspace unavailable");
  const defaultDelete = await fetchJson(`/workspaces/${defaultWorkspace.id}`, {
    headers: managementHeaders(),
    method: "DELETE",
  });
  const [preservedDefaultWorkspace] = await db
    .select({ id: workspace.id })
    .from(workspace)
    .where(eq(workspace.id, defaultWorkspace.id))
    .limit(1);
  assert(
    defaultDelete.response.status === 400 &&
      readString(readRecord(defaultDelete.body.error).message).includes(
        "default workspace cannot be deleted",
      ) &&
      preservedDefaultWorkspace?.id === defaultWorkspace.id,
    "default_workspace_delete_is_blocked",
    { status: defaultDelete.response.status },
  );

  const now = new Date();
  await db.insert(user).values(
    memberUserIds.map((id, index) => ({
      createdAt: now,
      email: `${id}@example.test`,
      emailVerified: true,
      id,
      name: `Workspace member ${index + 1}`,
      updatedAt: now,
    })),
  );

  const created = await fetchJson("/workspaces", {
    body: JSON.stringify({
      name: workspaceName,
      slug: workspaceSlug,
    }),
    headers: managementHeaders(),
    method: "POST",
  });
  workspaceId = readString(readRecord(created.body.data).id);
  assert(
    created.response.status === 201 && Boolean(workspaceId),
    "workspace_members_workspace_created",
    { status: created.response.status, workspace_id: workspaceId },
  );
  if (!workspaceId) throw new Error("workspace creation failed");

  const added = await fetchJson(`/workspaces/${workspaceId}/members/add`, {
    body: JSON.stringify({ user_ids: memberUserIds }),
    headers: managementHeaders(),
    method: "POST",
  });
  const addedMembers = readMembers(added.body.data);
  assert(
    added.response.ok &&
      added.body.added_count === 2 &&
      memberUserIds.every((id) =>
        addedMembers.some(
          (member) =>
            member.user_id === id &&
            member.workspace_id === workspaceId &&
            member.role === "member",
        ),
      ),
    "workspace_members_bulk_add_returns_member_role",
    { added_count: added.body.added_count, status: added.response.status },
  );

  const listed = await listMembers();
  assert(
    listed.response.ok &&
      listed.body.total_count === 3 &&
      listed.body.limit === 3 &&
      listed.body.offset === 0 &&
      listed.body.has_more === false &&
      listed.members.some(
        (member) => member.user_id === ownerUserId && member.role === "admin",
      ) &&
      memberUserIds.every((id) =>
        listed.members.some(
          (member) => member.user_id === id && member.role === "member",
        ),
      ),
    "workspace_members_list_reports_complete_count",
    { total_count: listed.body.total_count },
  );

  const existingMemberInvite = await inviteWorkspaceMemberByEmailForUser(
    ownerUserId,
    workspaceId,
    `${memberUserIds[1]}@example.test`,
    "admin",
  );
  const afterExistingMemberInvite = await listMembers();
  assert(
    Boolean(existingMemberInvite && 'error' in existingMemberInvite) &&
      afterExistingMemberInvite.members.some(
        (member) =>
          member.user_id === memberUserIds[1] && member.role === "member",
      ),
    "workspace_existing_member_invite_is_rejected_without_role_change",
    {
      status:
        existingMemberInvite && "status" in existingMemberInvite
          ? existingMemberInvite.status
          : null,
    },
  );

  const roleUpdate = await updateOpenRouterWorkspaceMemberRoleForUser(
    ownerUserId,
    workspaceId,
    memberUserIds[1],
    "member",
  );
  const afterRoleUpdate = await listMembers();
  assert(
    Boolean(roleUpdate && "data" in roleUpdate) &&
      afterRoleUpdate.members.some(
        (member) =>
          member.user_id === memberUserIds[1] && member.role === "member",
      ),
    "workspace_member_role_update_persists",
    {
      role: roleUpdate && "data" in roleUpdate ? roleUpdate.data.role : null,
    },
  );

  const actorUpdateFirstRace = await runWorkspaceActorDowngradeRoleRace({
    actorUserId: memberUserIds[0],
    first: "update",
    ownerUserId,
    targetUserId: memberUserIds[1],
    workspaceId,
  });
  assert(
    actorUpdateFirstRace.firstRequestBlocked &&
      actorUpdateFirstRace.bothRequestsBlocked &&
      actorUpdateFirstRace.updateStatus === 200 &&
      actorUpdateFirstRace.downgradeStatus === 200 &&
      actorUpdateFirstRace.actorRole === "member" &&
      actorUpdateFirstRace.targetRole === "admin",
    "workspace_actor_role_update_serializes_before_actor_downgrade",
    actorUpdateFirstRace,
  );

  await updateOpenRouterWorkspaceMemberRoleForUser(
    ownerUserId,
    workspaceId,
    memberUserIds[1],
    "member",
  );
  const actorDowngradeFirstRace = await runWorkspaceActorDowngradeRoleRace({
    actorUserId: memberUserIds[0],
    first: "downgrade",
    ownerUserId,
    targetUserId: memberUserIds[1],
    workspaceId,
  });
  assert(
    actorDowngradeFirstRace.firstRequestBlocked &&
      actorDowngradeFirstRace.bothRequestsBlocked &&
      actorDowngradeFirstRace.updateStatus === 403 &&
      actorDowngradeFirstRace.updateError.includes(
        "Only workspace admins",
      ) &&
      actorDowngradeFirstRace.downgradeStatus === 200 &&
      actorDowngradeFirstRace.actorRole === "member" &&
      actorDowngradeFirstRace.targetRole === "member",
    "workspace_actor_downgrade_blocks_stale_role_update",
    actorDowngradeFirstRace,
  );

  const pendingInvite = await inviteWorkspaceMemberByEmailForUser(
    ownerUserId,
    workspaceId,
    pendingInviteEmail,
    "admin",
  );
  const pendingInviteId =
    pendingInvite?.status === "invite_pending" ? pendingInvite.inviteId : "";
  const listedInvites = await listOpenRouterWorkspaceInvitesForUser(
    ownerUserId,
    workspaceId,
  );
  assert(
    pendingInvite?.status === "invite_pending" &&
      pendingInvite.role === "admin" &&
      !('acceptPath' in pendingInvite) &&
      Boolean(listedInvites && "data" in listedInvites) &&
      (listedInvites && "data" in listedInvites
        ? listedInvites.data.some(
            (invite) =>
              invite.id === pendingInviteId &&
              invite.email === pendingInviteEmail &&
              invite.role === "admin",
          )
        : false),
    "workspace_pending_invite_is_server_backed",
    {
      invite_count:
        listedInvites && "total_count" in listedInvites
          ? listedInvites.total_count
          : null,
      status:
        pendingInvite && "status" in pendingInvite
          ? pendingInvite.status
          : null,
    },
  );

  const cancelledInvite = pendingInviteId
    ? await cancelWorkspaceInviteForUser(
        ownerUserId,
        workspaceId,
        pendingInviteId,
      )
    : null;
  const afterInviteCancellation = await listOpenRouterWorkspaceInvitesForUser(
    ownerUserId,
    workspaceId,
  );
  assert(
    Boolean(
      cancelledInvite &&
        "cancelled_count" in cancelledInvite &&
        cancelledInvite.cancelled_count === 1,
    ) &&
      Boolean(afterInviteCancellation && "data" in afterInviteCancellation) &&
      (afterInviteCancellation && "data" in afterInviteCancellation
        ? afterInviteCancellation.total_count === 0
        : false),
    "workspace_pending_invite_can_be_cancelled",
    {
      cancelled_count:
        cancelledInvite && "cancelled_count" in cancelledInvite
          ? cancelledInvite.cancelled_count
          : null,
      remaining_invites:
        afterInviteCancellation && "total_count" in afterInviteCancellation
          ? afterInviteCancellation.total_count
          : null,
    },
  );

  const rejectedNonmemberAttribution = await fetchJson("/api/v1/keys", {
    body: JSON.stringify({
      creator_user_id: authenticatedMemberUserId,
      name: ownerNonmemberAttributionKeyName,
      workspace_id: workspaceId,
    }),
    headers: managementHeaders(),
    method: "POST",
  });
  const [unexpectedNonmemberAttributionKey] = await db
    .select({ id: apiKey.id })
    .from(apiKey)
    .where(eq(apiKey.name, ownerNonmemberAttributionKeyName))
    .limit(1);
  assert(
    rejectedNonmemberAttribution.response.status === 400 &&
      readString(readRecord(rejectedNonmemberAttribution.body.error).code) ===
        "invalid_creator_user_id" &&
      !unexpectedNonmemberAttributionKey,
    "workspace_owner_cannot_attribute_key_to_nonmember",
    {
      persisted: Boolean(unexpectedNonmemberAttributionKey),
      status: rejectedNonmemberAttribution.response.status,
    },
  );

  const createdMemberAttribution = await fetchJson("/api/v1/keys", {
    body: JSON.stringify({
      creator_user_id: memberUserIds[0],
      name: ownerMemberAttributionKeyName,
      workspace_id: workspaceId,
    }),
    headers: managementHeaders(),
    method: "POST",
  });
  const createdMemberAttributionData = readRecord(
    createdMemberAttribution.body.data,
  );
  const createdMemberAttributionHash = readString(
    createdMemberAttributionData.hash,
  );
  const [persistedMemberAttributionKey] = await db
    .select({
      creatorUserId: apiKey.creatorUserId,
      id: apiKey.id,
      userId: apiKey.userId,
      workspaceId: apiKey.workspaceId,
    })
    .from(apiKey)
    .where(eq(apiKey.name, ownerMemberAttributionKeyName))
    .limit(1);
  assert(
    createdMemberAttribution.response.status === 201 &&
      createdMemberAttributionData.creator_user_id === memberUserIds[0] &&
      createdMemberAttributionData.workspace_id === workspaceId &&
      persistedMemberAttributionKey?.creatorUserId === memberUserIds[0] &&
      persistedMemberAttributionKey.userId === ownerUserId &&
      persistedMemberAttributionKey.workspaceId === workspaceId,
    "workspace_owner_key_persists_member_creator_attribution",
    {
      creator_user_id: persistedMemberAttributionKey?.creatorUserId ?? null,
      owner_user_id: persistedMemberAttributionKey?.userId ?? null,
      status: createdMemberAttribution.response.status,
    },
  );

  const blockedAttributedMemberRemoval = await removeMembers([memberUserIds[0]]);
  const membersAfterAttributedRemovalBlock = await listMembers();
  assert(
    blockedAttributedMemberRemoval.response.status === 400 &&
      membersAfterAttributedRemovalBlock.members.some(
        (member) => member.user_id === memberUserIds[0],
      ),
    "workspace_member_attributed_key_blocks_member_removal",
    { status: blockedAttributedMemberRemoval.response.status },
  );

  const revokedMemberAttribution = createdMemberAttributionHash
    ? await fetchJson(
        `/api/v1/keys/${encodeURIComponent(createdMemberAttributionHash)}`,
        { headers: managementHeaders(), method: "DELETE" },
      )
    : null;
  assert(
    revokedMemberAttribution?.response.ok === true &&
      revokedMemberAttribution.body.deleted === true,
    "workspace_member_attributed_key_can_be_revoked",
    { status: revokedMemberAttribution?.response.status ?? null },
  );

  const sessionMemberAdded = await fetchJson(
    `/workspaces/${workspaceId}/members/add`,
    {
      body: JSON.stringify({ user_ids: [authenticatedMemberUserId] }),
      headers: managementHeaders(),
      method: "POST",
    },
  );
  const memberVisibleWorkspaces = await listOpenRouterWorkspacesForUser(
    authenticatedMemberUserId,
    { limit: 100 },
  );
  const memberVisibleWorkspace = await getOpenRouterWorkspaceForUser(
    authenticatedMemberUserId,
    workspaceId,
  );
  assert(
    sessionMemberAdded.response.ok &&
      sessionMemberAdded.body.added_count === 1 &&
      memberVisibleWorkspaces.data.some((row) => row.id === workspaceId) &&
      memberVisibleWorkspace?.data.id === workspaceId,
    "workspace_assigned_member_can_list_and_read_workspace",
    {
      list_visible: memberVisibleWorkspaces.data.some(
        (row) => row.id === workspaceId,
      ),
      read_visible: memberVisibleWorkspace?.data.id === workspaceId,
    },
  );

  const memberDashboard = await fetch(`${baseUrl}/dashboard`, {
    headers: { cookie: authenticatedMemberCookie },
  });
  const memberDashboardHtml = await memberDashboard.text();
  assert(
    memberDashboard.ok && memberDashboardHtml.includes(workspaceName),
    "workspace_assigned_member_dashboard_contains_workspace",
    {
      status: memberDashboard.status,
      workspace_visible: memberDashboardHtml.includes(workspaceName),
    },
  );

  const blockedMemberUpdate = await updateOpenRouterWorkspaceForUser(
    authenticatedMemberUserId,
    workspaceId,
    { name: `${workspaceName} unauthorized` },
  );
  const [workspaceAfterBlockedMemberUpdate] = await db
    .select({ name: workspace.name })
    .from(workspace)
    .where(eq(workspace.id, workspaceId))
    .limit(1);
  assert(
    Boolean(
      blockedMemberUpdate &&
        "error" in blockedMemberUpdate &&
        blockedMemberUpdate.status === 403,
    ) && workspaceAfterBlockedMemberUpdate?.name === workspaceName,
    "workspace_member_cannot_update_workspace_settings",
    {
      name_preserved: workspaceAfterBlockedMemberUpdate?.name === workspaceName,
      status:
        blockedMemberUpdate && "status" in blockedMemberUpdate
          ? blockedMemberUpdate.status
          : null,
    },
  );

  const promotedSessionMember = await updateOpenRouterWorkspaceMemberRoleForUser(
    ownerUserId,
    workspaceId,
    authenticatedMemberUserId,
    "admin",
  );
  assert(
    Boolean(
      promotedSessionMember &&
        "data" in promotedSessionMember &&
        promotedSessionMember.data.role === "admin",
    ),
    "workspace_member_promoted_before_management_key_race",
    {
      role:
        promotedSessionMember && "data" in promotedSessionMember
          ? promotedSessionMember.data.role
          : null,
    },
  );

  const delegatedAdminManagementKey = await fetchJson("/api/v1/keys", {
    body: JSON.stringify({
      canManageKeys: true,
      creator_user_id: authenticatedMemberUserId,
      name: ownerDelegatedAdminManagementKeyName,
      workspace_id: workspaceId,
    }),
    headers: managementHeaders(),
    method: "POST",
  });
  const delegatedAdminManagementKeyData = readRecord(
    delegatedAdminManagementKey.body.data,
  );
  const delegatedAdminManagementKeyHash = readString(
    delegatedAdminManagementKeyData.hash,
  );
  assert(
    delegatedAdminManagementKey.response.status === 201 &&
      delegatedAdminManagementKeyData.creator_user_id ===
        authenticatedMemberUserId &&
      delegatedAdminManagementKeyData.is_management_key === true &&
      delegatedAdminManagementKeyData.workspace_id === workspaceId,
    "workspace_owner_can_delegate_management_key_to_admin",
    {
      creator_user_id: delegatedAdminManagementKeyData.creator_user_id ?? null,
      status: delegatedAdminManagementKey.response.status,
    },
  );

  const blockedDelegatedAdminDowngrade =
    await updateOpenRouterWorkspaceMemberRoleForUser(
      ownerUserId,
      workspaceId,
      authenticatedMemberUserId,
      "member",
    );
  assert(
    Boolean(
      blockedDelegatedAdminDowngrade &&
        "error" in blockedDelegatedAdminDowngrade &&
        blockedDelegatedAdminDowngrade.status === 400 &&
        blockedDelegatedAdminDowngrade.error.includes("active management keys"),
    ),
    "workspace_delegated_management_key_blocks_admin_downgrade",
    {
      status:
        blockedDelegatedAdminDowngrade &&
        "status" in blockedDelegatedAdminDowngrade
          ? blockedDelegatedAdminDowngrade.status
          : null,
    },
  );

  const revokedDelegatedAdminManagementKey = delegatedAdminManagementKeyHash
    ? await fetchJson(
        `/api/v1/keys/${encodeURIComponent(delegatedAdminManagementKeyHash)}`,
        { headers: managementHeaders(), method: "DELETE" },
      )
    : null;
  assert(
    revokedDelegatedAdminManagementKey?.response.ok === true,
    "workspace_delegated_management_key_revoked_before_admin_downgrade",
    { status: revokedDelegatedAdminManagementKey?.response.status ?? null },
  );

  const delegatedAdminDowngrade = await updateOpenRouterWorkspaceMemberRoleForUser(
    ownerUserId,
    workspaceId,
    authenticatedMemberUserId,
    "member",
  );
  assert(
    Boolean(
      delegatedAdminDowngrade &&
        "data" in delegatedAdminDowngrade &&
        delegatedAdminDowngrade.data.role === "member",
    ),
    "workspace_admin_downgrades_after_delegated_management_key_revocation",
    {
      role:
        delegatedAdminDowngrade && "data" in delegatedAdminDowngrade
          ? delegatedAdminDowngrade.data.role
          : null,
    },
  );

  const rejectedMemberDelegatedManagementKey = await fetchJson(
    "/api/v1/keys",
    {
      body: JSON.stringify({
        canManageKeys: true,
        creator_user_id: authenticatedMemberUserId,
        name: `${ownerDelegatedAdminManagementKeyName} rejected`,
        workspace_id: workspaceId,
      }),
      headers: managementHeaders(),
      method: "POST",
    },
  );
  assert(
    rejectedMemberDelegatedManagementKey.response.status === 403 &&
      readString(readRecord(rejectedMemberDelegatedManagementKey.body.error).code) ===
        "invalid_creator_user_id",
    "workspace_owner_cannot_delegate_management_key_to_member",
    { status: rejectedMemberDelegatedManagementKey.response.status },
  );

  const rePromotedSessionMember =
    await updateOpenRouterWorkspaceMemberRoleForUser(
      ownerUserId,
      workspaceId,
      authenticatedMemberUserId,
      "admin",
    );
  if (!rePromotedSessionMember || !("data" in rePromotedSessionMember)) {
    throw new Error("workspace admin re-promotion failed");
  }

  const adminCreateFirstRace = await runWorkspaceAdminDowngradeKeyRace({
    first: "create",
    keyName: adminCreateFirstManagementKeyName,
    memberCookie: authenticatedMemberCookie,
    memberUserId: authenticatedMemberUserId,
    ownerUserId,
    workspaceId,
  });
  adminCreateFirstManagementKeyId = adminCreateFirstRace.keyInternalId;
  assert(
    adminCreateFirstRace.firstRequestBlocked &&
      adminCreateFirstRace.bothRequestsBlocked &&
      adminCreateFirstRace.createStatus === 200 &&
      adminCreateFirstRace.keyCount === 1 &&
      adminCreateFirstRace.keyCanManageKeys === true &&
      adminCreateFirstRace.memberRole === "admin" &&
      adminCreateFirstRace.downgradeStatus === 400 &&
      adminCreateFirstRace.downgradeError.includes("active management keys"),
    "workspace_admin_management_key_create_wins_downgrade_race",
    adminCreateFirstRace,
  );

  if (adminCreateFirstRace.keyPublicId) {
    const revokedManagementRaceKey = await fetchJson("/api/keys", {
      body: JSON.stringify({ id: adminCreateFirstRace.keyPublicId }),
      headers: {
        cookie: authenticatedMemberCookie,
        "content-type": "application/json",
      },
      method: "DELETE",
    });
    assert(
      revokedManagementRaceKey.response.ok &&
        revokedManagementRaceKey.body.deleted === true,
      "workspace_admin_management_key_revoked_before_downgrade_first",
      { status: revokedManagementRaceKey.response.status },
    );
  }

  const adminDowngradeFirstRace = await runWorkspaceAdminDowngradeKeyRace({
    first: "downgrade",
    keyName: adminDowngradeFirstManagementKeyName,
    memberCookie: authenticatedMemberCookie,
    memberUserId: authenticatedMemberUserId,
    ownerUserId,
    workspaceId,
  });
  assert(
    adminDowngradeFirstRace.firstRequestBlocked &&
      adminDowngradeFirstRace.bothRequestsBlocked &&
      adminDowngradeFirstRace.downgradeStatus === 200 &&
      adminDowngradeFirstRace.memberRole === "member" &&
      adminDowngradeFirstRace.createStatus === 403 &&
      adminDowngradeFirstRace.createCode === "invalid_request" &&
      adminDowngradeFirstRace.keyCount === 0,
    "workspace_admin_downgrade_wins_management_key_create_race",
    adminDowngradeFirstRace,
  );

  const promotedForUpdateRace =
    await updateOpenRouterWorkspaceMemberRoleForUser(
      ownerUserId,
      workspaceId,
      authenticatedMemberUserId,
      "admin",
    );
  if (!promotedForUpdateRace || !("data" in promotedForUpdateRace)) {
    throw new Error("workspace admin update race promotion failed");
  }
  await db.insert(apiKey).values({
    id: adminUpdateFirstKeyId,
    keyHash: adminUpdateFirstKeyHash,
    keyLast4: "updt",
    keyPrefix: "sk-agw-update",
    name: adminUpdateFirstKeyName,
    userId: authenticatedMemberUserId,
    workspaceId,
  });
  const adminUpdateFirstRace = await runWorkspaceAdminDowngradeKeyRace({
    first: "create",
    keyName: adminUpdateFirstKeyName,
    keyPublicId: adminUpdateFirstKeyHash,
    memberCookie: authenticatedMemberCookie,
    memberUserId: authenticatedMemberUserId,
    operation: "promote",
    ownerUserId,
    workspaceId,
  });
  assert(
    adminUpdateFirstRace.firstRequestBlocked &&
      adminUpdateFirstRace.bothRequestsBlocked &&
      adminUpdateFirstRace.createStatus === 200 &&
      adminUpdateFirstRace.keyCount === 1 &&
      adminUpdateFirstRace.keyCanManageKeys === true &&
      adminUpdateFirstRace.memberRole === "admin" &&
      adminUpdateFirstRace.downgradeStatus === 400,
    "workspace_admin_key_promotion_wins_downgrade_race",
    adminUpdateFirstRace,
  );
  await revokeDashboardKey(
    adminUpdateFirstKeyHash,
    "workspace_admin_promoted_key_revoked_before_downgrade_first",
  );

  await db.insert(apiKey).values({
    id: adminDowngradeFirstUpdateKeyId,
    keyHash: adminDowngradeFirstUpdateKeyHash,
    keyLast4: "down",
    keyPrefix: "sk-agw-down",
    name: adminDowngradeFirstUpdateKeyName,
    userId: authenticatedMemberUserId,
    workspaceId,
  });
  const adminDowngradeFirstUpdateRace =
    await runWorkspaceAdminDowngradeKeyRace({
      first: "downgrade",
      keyName: adminDowngradeFirstUpdateKeyName,
      keyPublicId: adminDowngradeFirstUpdateKeyHash,
      memberCookie: authenticatedMemberCookie,
      memberUserId: authenticatedMemberUserId,
      operation: "promote",
      ownerUserId,
      workspaceId,
    });
  assert(
    adminDowngradeFirstUpdateRace.firstRequestBlocked &&
      adminDowngradeFirstUpdateRace.bothRequestsBlocked &&
      adminDowngradeFirstUpdateRace.downgradeStatus === 200 &&
      adminDowngradeFirstUpdateRace.memberRole === "member" &&
      adminDowngradeFirstUpdateRace.createStatus === 403 &&
      adminDowngradeFirstUpdateRace.createCode === "invalid_request" &&
      adminDowngradeFirstUpdateRace.keyCount === 1 &&
      adminDowngradeFirstUpdateRace.keyCanManageKeys === false,
    "workspace_admin_downgrade_wins_key_promotion_race",
    adminDowngradeFirstUpdateRace,
  );
  await revokeDashboardKey(
    adminDowngradeFirstUpdateKeyHash,
    "workspace_member_normal_key_revoked_after_downgrade_race",
  );

  const blockedManagementKey = await fetchJson("/api/keys", {
    body: JSON.stringify({
      canManageKeys: true,
      name: authenticatedMemberManagementKeyName,
      workspaceId,
    }),
    headers: {
      cookie: authenticatedMemberCookie,
      "content-type": "application/json",
    },
    method: "POST",
  });
  const [unexpectedManagementKey] = await db
    .select({ id: apiKey.id })
    .from(apiKey)
    .where(eq(apiKey.name, authenticatedMemberManagementKeyName))
    .limit(1);
  assert(
    blockedManagementKey.response.status === 403 &&
      blockedManagementKey.body.code === "invalid_request" &&
      !unexpectedManagementKey,
    "workspace_member_management_key_escalation_is_blocked",
    {
      code: blockedManagementKey.body.code,
      persisted: Boolean(unexpectedManagementKey),
      status: blockedManagementKey.response.status,
    },
  );

  const createdMemberKey = await fetchJson("/api/keys", {
    body: JSON.stringify({ name: authenticatedMemberKeyName, workspaceId }),
    headers: {
      cookie: authenticatedMemberCookie,
      "content-type": "application/json",
    },
    method: "POST",
  });
  const memberKeyPublicId = readString(createdMemberKey.body.id);
  const memberKeyPlaintext = readString(createdMemberKey.body.plaintextKey);
  const memberKeyReceipt = readRecord(createdMemberKey.body.created_key);
  const [persistedMemberKey] = memberKeyPublicId
    ? await db
        .select({
          canManageKeys: apiKey.canManageKeys,
          creatorUserId: apiKey.creatorUserId,
          id: apiKey.id,
          revokedAt: apiKey.revokedAt,
          userId: apiKey.userId,
          workspaceId: apiKey.workspaceId,
        })
        .from(apiKey)
        .where(eq(apiKey.keyHash, memberKeyPublicId))
        .limit(1)
    : [];
  authenticatedMemberKeyId = persistedMemberKey?.id ?? "";
  assert(
    createdMemberKey.response.ok &&
      Boolean(memberKeyPublicId) &&
      Boolean(memberKeyPlaintext) &&
      persistedMemberKey?.creatorUserId === authenticatedMemberUserId &&
      persistedMemberKey?.userId === authenticatedMemberUserId &&
      persistedMemberKey.workspaceId === workspaceId &&
      persistedMemberKey.canManageKeys === false &&
      memberKeyReceipt.workspace_id === workspaceId &&
      memberKeyReceipt.can_manage_keys === false,
    "workspace_member_creates_own_scoped_api_key",
    {
      can_manage_keys: persistedMemberKey?.canManageKeys ?? null,
      creator_user_id: persistedMemberKey?.creatorUserId ?? null,
      status: createdMemberKey.response.status,
      workspace_id: persistedMemberKey?.workspaceId ?? null,
    },
  );

  const blockedMemberKeyPromotion = await fetchJson("/api/keys", {
    body: JSON.stringify({
      allowedModels: "",
      canManageKeys: true,
      id: memberKeyPublicId,
    }),
    headers: {
      cookie: authenticatedMemberCookie,
      "content-type": "application/json",
    },
    method: "PATCH",
  });
  const [memberKeyAfterBlockedPromotion] = authenticatedMemberKeyId
    ? await db
        .select({ canManageKeys: apiKey.canManageKeys })
        .from(apiKey)
        .where(eq(apiKey.id, authenticatedMemberKeyId))
        .limit(1)
    : [];
  assert(
    blockedMemberKeyPromotion.response.status === 403 &&
      memberKeyAfterBlockedPromotion?.canManageKeys === false,
    "workspace_member_cannot_promote_scoped_api_key",
    {
      can_manage_keys: memberKeyAfterBlockedPromotion?.canManageKeys ?? null,
      status: blockedMemberKeyPromotion.response.status,
    },
  );

  const memberKeyProbe = await fetch(`${baseUrl}/api/v1/key`, {
    headers: { authorization: `Bearer ${memberKeyPlaintext}` },
  });
  const memberKeyProbeBody = readRecord(await memberKeyProbe.json());
  assert(
    memberKeyProbe.status === 200 &&
      readRecord(memberKeyProbeBody.data).creator_user_id ===
        authenticatedMemberUserId,
    "workspace_member_scoped_key_authenticates",
    {
      creator_user_id: readRecord(memberKeyProbeBody.data).creator_user_id,
      status: memberKeyProbe.status,
    },
  );

  const memberChatResponse = await fetch(`${baseUrl}/v1/chat/completions`, {
    body: JSON.stringify({
      max_tokens: 32,
      messages: [
        {
          content: "Confirm this workspace member key can run inference.",
          role: "user",
        },
      ],
      model: "openai/gpt-4.1-mini",
    }),
    headers: {
      authorization: `Bearer ${memberKeyPlaintext}`,
      "content-type": "application/json",
    },
    method: "POST",
  });
  const memberChatBody = readRecord(await memberChatResponse.json());
  const memberGenerationId =
    memberChatResponse.headers.get("x-generation-id")?.trim() ?? "";
  const memberChatUsage = readRecord(memberChatBody.usage);
  assert(
    memberChatResponse.status === 200 &&
      memberChatBody.object === "chat.completion" &&
      Boolean(memberGenerationId) &&
      readNumber(memberChatUsage.total_tokens) > 0,
    "workspace_member_scoped_key_runs_inference",
    {
      generation_id: memberGenerationId,
      status: memberChatResponse.status,
      total_tokens: readNumber(memberChatUsage.total_tokens),
    },
  );

  const memberGenerationResponse = await fetch(
    `${baseUrl}/api/v1/generation?id=${encodeURIComponent(memberGenerationId)}`,
    { headers: { authorization: `Bearer ${memberKeyPlaintext}` } },
  );
  const memberGenerationBody = readRecord(
    await memberGenerationResponse.json(),
  );
  const memberGeneration = readRecord(memberGenerationBody.data);
  const memberGenerationCostMicroUsd = readNumber(
    memberGeneration.total_cost_micro_usd,
  );
  assert(
    memberGenerationResponse.status === 200 &&
      memberGeneration.id === memberGenerationId &&
      memberGeneration.api_key_id === memberKeyPublicId &&
      memberGeneration.workspace_id === workspaceId &&
      memberGeneration.model === "openai/gpt-4.1-mini" &&
      readNumber(memberGeneration.tokens_total) > 0 &&
      memberGenerationCostMicroUsd > 0,
    "workspace_member_generation_preserves_key_and_workspace_attribution",
    {
      api_key_id: memberGeneration.api_key_id ?? null,
      cost_micro_usd: memberGenerationCostMicroUsd,
      generation_id: memberGeneration.id ?? null,
      model: memberGeneration.model ?? null,
      status: memberGenerationResponse.status,
      workspace_id: memberGeneration.workspace_id ?? null,
    },
  );

  const memberKeyAfterInferenceResponse = await fetch(`${baseUrl}/api/v1/key`, {
    headers: { authorization: `Bearer ${memberKeyPlaintext}` },
  });
  const memberKeyAfterInferenceBody = readRecord(
    await memberKeyAfterInferenceResponse.json(),
  );
  const memberKeyAfterInference = readRecord(
    memberKeyAfterInferenceBody.data,
  );
  const memberKeyUsageMicroUsd = Math.round(
    readNumber(memberKeyAfterInference.usage) * 1_000_000,
  );
  const memberKeyDailyUsageMicroUsd = Math.round(
    readNumber(memberKeyAfterInference.usage_daily) * 1_000_000,
  );
  assert(
    memberKeyAfterInferenceResponse.status === 200 &&
      memberGenerationCostMicroUsd > 0 &&
      memberKeyUsageMicroUsd === memberGenerationCostMicroUsd &&
      memberKeyDailyUsageMicroUsd === memberGenerationCostMicroUsd,
    "workspace_member_scoped_key_usage_matches_generation",
    {
      generation_cost_micro_usd: memberGenerationCostMicroUsd,
      status: memberKeyAfterInferenceResponse.status,
      usage_daily_micro_usd: memberKeyDailyUsageMicroUsd,
      usage_micro_usd: memberKeyUsageMicroUsd,
    },
  );

  const blockedSessionMemberRemoval = await removeMembers([
    authenticatedMemberUserId,
  ]);
  const afterBlockedSessionMemberRemoval = await listMembers();
  assert(
    blockedSessionMemberRemoval.response.status === 400 &&
      afterBlockedSessionMemberRemoval.members.some(
        (member) => member.user_id === authenticatedMemberUserId,
      ),
    "workspace_member_active_key_blocks_own_removal",
    {
      member_preserved: afterBlockedSessionMemberRemoval.members.some(
        (member) => member.user_id === authenticatedMemberUserId,
      ),
      status: blockedSessionMemberRemoval.response.status,
    },
  );

  const revokedMemberKey = await fetchJson("/api/keys", {
    body: JSON.stringify({ id: memberKeyPublicId }),
    headers: {
      cookie: authenticatedMemberCookie,
      "content-type": "application/json",
    },
    method: "DELETE",
  });
  const [persistedRevokedMemberKey] = authenticatedMemberKeyId
    ? await db
        .select({ revokedAt: apiKey.revokedAt })
        .from(apiKey)
        .where(eq(apiKey.id, authenticatedMemberKeyId))
        .limit(1)
    : [];
  assert(
    revokedMemberKey.response.ok &&
      revokedMemberKey.body.deleted === true &&
      persistedRevokedMemberKey?.revokedAt instanceof Date,
    "workspace_member_revokes_key_before_removal",
    {
      revoked: persistedRevokedMemberKey?.revokedAt instanceof Date,
      status: revokedMemberKey.response.status,
    },
  );

  const createFirstRace = await runWorkspaceMemberKeyRemovalRace({
    first: "create",
    keyName: memberCreateFirstRaceKeyName,
    memberCookie: authenticatedMemberCookie,
    memberUserId: authenticatedMemberUserId,
    workspaceId,
  });
  memberCreateFirstRaceKeyId = createFirstRace.keyInternalId;
  assert(
    createFirstRace.firstRequestBlocked &&
      createFirstRace.bothRequestsBlocked &&
      createFirstRace.createStatus === 200 &&
      createFirstRace.keyCount === 1 &&
      Boolean(createFirstRace.keyPublicId) &&
      createFirstRace.removeStatus === 400 &&
      createFirstRace.removeErrorCode === "workspace_invalid" &&
      createFirstRace.removeErrorMessage.includes("active API keys") &&
      createFirstRace.keyUserId === authenticatedMemberUserId &&
      createFirstRace.keyWorkspaceId === workspaceId &&
      createFirstRace.membershipPreserved,
    "workspace_member_key_create_wins_removal_race",
    createFirstRace,
  );

  if (createFirstRace.keyPublicId) {
    const revokedRaceKey = await fetchJson("/api/keys", {
      body: JSON.stringify({ id: createFirstRace.keyPublicId }),
      headers: {
        cookie: authenticatedMemberCookie,
        "content-type": "application/json",
      },
      method: "DELETE",
    });
    assert(
      revokedRaceKey.response.ok && revokedRaceKey.body.deleted === true,
      "workspace_member_race_key_revoked_before_remove_first",
      { status: revokedRaceKey.response.status },
    );
  }

  const removeFirstRace = await runWorkspaceMemberKeyRemovalRace({
    first: "remove",
    keyName: memberRemoveFirstRaceKeyName,
    memberCookie: authenticatedMemberCookie,
    memberUserId: authenticatedMemberUserId,
    workspaceId,
  });
  assert(
    removeFirstRace.firstRequestBlocked &&
      removeFirstRace.bothRequestsBlocked &&
      removeFirstRace.removeStatus === 200 &&
      removeFirstRace.removedCount === 1 &&
      removeFirstRace.createStatus === 404 &&
      removeFirstRace.createCode === "workspace_not_found" &&
      removeFirstRace.keyCount === 0 &&
      !removeFirstRace.membershipPreserved,
    "workspace_member_removal_wins_key_create_race",
    removeFirstRace,
  );

  await db.insert(apiKey).values({
    id: activeKeyId,
    keyHash: createHash("sha256").update(activePlaintextKey).digest("hex"),
    keyLast4: "smok",
    keyPrefix: "sk-agw-smoke",
    name: "Workspace members active-key blocker",
    userId: memberUserIds[0],
    workspaceId,
  });

  const memberKeyBeforeDelete = await fetch(`${baseUrl}/api/v1/key`, {
    headers: { authorization: `Bearer ${activePlaintextKey}` },
  });
  assert(
    memberKeyBeforeDelete.status === 200,
    "workspace_member_key_authenticates_before_delete",
    { status: memberKeyBeforeDelete.status },
  );

  const blocked = await removeMembers(memberUserIds);
  const blockedError = readRecord(blocked.body.error);
  assert(
    blocked.response.status === 400 &&
      blockedError.code === "workspace_invalid" &&
      readString(blockedError.message).includes("active API keys"),
    "workspace_members_active_key_blocks_bulk_remove",
    { code: blockedError.code, status: blocked.response.status },
  );
  const afterBlocked = await listMembers();
  assert(
    afterBlocked.body.total_count === 3 &&
      memberUserIds.every((id) =>
        afterBlocked.members.some((member) => member.user_id === id),
      ),
    "workspace_members_blocker_preserves_batch",
    { total_count: afterBlocked.body.total_count },
  );

  await db
    .update(apiKey)
    .set({ disabledAt: new Date() })
    .where(eq(apiKey.id, activeKeyId));
  const removed = await removeMembers(memberUserIds);
  const [revokedDisabledMemberKey] = await db
    .select({ revokedAt: apiKey.revokedAt })
    .from(apiKey)
    .where(eq(apiKey.id, activeKeyId))
    .limit(1);
  const removedMemberKeyProbe = await fetch(`${baseUrl}/api/v1/key`, {
    headers: { authorization: `Bearer ${activePlaintextKey}` },
  });
  assert(
    removed.response.ok &&
      removed.body.removed_count === 2 &&
      revokedDisabledMemberKey?.revokedAt instanceof Date &&
      removedMemberKeyProbe.status === 401,
    "workspace_members_remove_revokes_disabled_keys",
    {
      key_revoked: revokedDisabledMemberKey?.revokedAt instanceof Date,
      removed_count: removed.body.removed_count,
      status: removed.response.status,
      key_status: removedMemberKeyProbe.status,
    },
  );

  const ownerOnly = await listMembers();
  const ownerRemoval = await removeMembers([ownerUserId]);
  const afterOwnerRemoval = await listMembers();
  assert(
    ownerOnly.body.total_count === 1 &&
      ownerRemoval.response.ok &&
      ownerRemoval.body.removed_count === 0 &&
      afterOwnerRemoval.body.total_count === 1 &&
      afterOwnerRemoval.members.some(
        (member) => member.user_id === ownerUserId && member.role === "admin",
      ),
    "workspace_members_owner_is_preserved",
    { removed_count: ownerRemoval.body.removed_count },
  );

  await db.insert(apiKey).values({
    id: workspaceDeleteBlockerKeyId,
    keyHash: createHash("sha256")
      .update(workspaceDeleteBlockerPlaintextKey)
      .digest("hex"),
    keyLast4: "dele",
    keyPrefix: "sk-agw-delete",
    name: "Workspace delete blocker",
    userId: ownerUserId,
    workspaceId,
  });

  const blockedWorkspaceDelete = await fetchJson(`/workspaces/${workspaceId}`, {
    headers: managementHeaders(),
    method: "DELETE",
  });
  const blockedWorkspaceDeleteError = readRecord(
    blockedWorkspaceDelete.body.error,
  );
  const [preservedWorkspace] = await db
    .select({ id: workspace.id })
    .from(workspace)
    .where(eq(workspace.id, workspaceId))
    .limit(1);
  const [preservedKey] = await db
    .select({ id: apiKey.id })
    .from(apiKey)
    .where(eq(apiKey.id, workspaceDeleteBlockerKeyId))
    .limit(1);
  assert(
    blockedWorkspaceDelete.response.status === 400 &&
      blockedWorkspaceDeleteError.code === "workspace_invalid" &&
      readString(blockedWorkspaceDeleteError.message).includes(
        "Delete the workspace API keys first",
      ) &&
      preservedWorkspace?.id === workspaceId &&
      preservedKey?.id === workspaceDeleteBlockerKeyId,
    "workspace_delete_with_unrevoked_key_is_blocked_without_mutation",
    {
      api_key_preserved: preservedKey?.id === workspaceDeleteBlockerKeyId,
      status: blockedWorkspaceDelete.response.status,
      workspace_preserved: preservedWorkspace?.id === workspaceId,
    },
  );

  await db
    .update(apiKey)
    .set({ revokedAt: new Date() })
    .where(eq(apiKey.id, workspaceDeleteBlockerKeyId));
  const deleted = await fetchJson(`/workspaces/${workspaceId}`, {
    headers: managementHeaders(),
    method: "DELETE",
  });
  const workspaceDeleted = deleted.response.ok && deleted.body.deleted === true;
  assert(workspaceDeleted, "workspace_members_workspace_deleted", {
    status: deleted.response.status,
  });
  if (workspaceDeleted) {
    workspaceId = "";
    const [remainingDeletedWorkspaceKey] = await db
      .select({ value: count() })
      .from(apiKey)
      .where(eq(apiKey.id, workspaceDeleteBlockerKeyId));
    const deletedWorkspaceKeyResponse = await fetch(`${baseUrl}/api/v1/key`, {
      headers: {
        authorization: `Bearer ${workspaceDeleteBlockerPlaintextKey}`,
      },
    });
    assert(
      remainingDeletedWorkspaceKey?.value === 0 &&
        deletedWorkspaceKeyResponse.status === 401,
      "workspace_delete_cascades_revoked_key",
      {
        key_count: remainingDeletedWorkspaceKey?.value,
        status: deletedWorkspaceKeyResponse.status,
      },
    );
  }

  const raceWorkspace = await fetchJson("/workspaces", {
    body: JSON.stringify({
      name: `Workspace delete race ${suffix}`,
      slug: `workspace-delete-race-${suffix.slice(0, 12)}`,
    }),
    headers: managementHeaders(),
    method: "POST",
  });
  raceWorkspaceId = readString(readRecord(raceWorkspace.body.data).id);
  if (!raceWorkspaceId) throw new Error("race workspace creation failed");
  const race = await runWorkspaceDeleteInsertRace({
    keyId: raceKeyId,
    userId: ownerUserId,
    workspaceId: raceWorkspaceId,
  });
  assert(
    race.insertErrorCode === "23503" &&
      race.insertErrorConstraint ===
        "api_key_workspace_id_workspace_id_fk" &&
      race.insertWasBlocked &&
      race.remainingKeys === 0 &&
      race.remainingWorkspaces === 0,
    "workspace_delete_race_rejects_concurrent_key_insert",
    race,
  );
  raceWorkspaceId = "";

  const apiRaceWorkspace = await fetchJson("/workspaces", {
    body: JSON.stringify({
      name: `Workspace API delete race ${suffix}`,
      slug: `workspace-api-race-${suffix.slice(0, 12)}`,
    }),
    headers: managementHeaders(),
    method: "POST",
  });
  apiRaceWorkspaceId = readString(readRecord(apiRaceWorkspace.body.data).id);
  if (!apiRaceWorkspaceId) {
    throw new Error("API race workspace creation failed");
  }
  const apiRace = await runWorkspaceDeleteApiCreateRace({
    keyName: apiRaceKeyName,
    workspaceId: apiRaceWorkspaceId,
  });
  assert(
    apiRace.requestWasBlocked &&
      apiRace.status === 404 &&
      apiRace.errorCode === "workspace_not_found" &&
      apiRace.remainingKeys === 0 &&
      apiRace.remainingWorkspaces === 0,
    "workspace_delete_api_key_create_race_returns_404",
    apiRace,
  );
  apiRaceWorkspaceId = "";

  await db.insert(apiKey).values({
    id: apiUpdateRaceKeyId,
    keyHash: createHash("sha256").update(apiUpdateRaceKeyId).digest("hex"),
    keyLast4: "race",
    keyPrefix: "sk-agw-update-race",
    name: "Workspace API update race key",
    userId: ownerUserId,
    workspaceId: null,
  });
  const apiUpdateRaceWorkspace = await fetchJson("/workspaces", {
    body: JSON.stringify({
      name: `Workspace API update race ${suffix}`,
      slug: `workspace-update-race-${suffix.slice(0, 12)}`,
    }),
    headers: managementHeaders(),
    method: "POST",
  });
  apiUpdateRaceWorkspaceId = readString(
    readRecord(apiUpdateRaceWorkspace.body.data).id,
  );
  if (!apiUpdateRaceWorkspaceId) {
    throw new Error("API update race workspace creation failed");
  }
  const conflictingUpdate = await fetchJson("/api/v1/keys", {
    body: JSON.stringify({
      disabled: true,
      id: apiUpdateRaceKeyId,
      workspace_id: apiUpdateRaceWorkspaceId,
    }),
    headers: managementHeaders(),
    method: "PATCH",
  });
  const [keyAfterConflictingUpdate] = await db
    .select({ disabledAt: apiKey.disabledAt, workspaceId: apiKey.workspaceId })
    .from(apiKey)
    .where(eq(apiKey.id, apiUpdateRaceKeyId))
    .limit(1);
  assert(
    conflictingUpdate.response.status === 400 &&
      readString(readRecord(conflictingUpdate.body.error).code) ===
        "invalid_request" &&
      keyAfterConflictingUpdate?.disabledAt === null &&
      keyAfterConflictingUpdate?.workspaceId === null,
    "workspace_key_disabled_scope_conflict_is_rejected_without_mutation",
    {
      disabled_at: keyAfterConflictingUpdate?.disabledAt ?? null,
      status: conflictingUpdate.response.status,
      workspace_id: keyAfterConflictingUpdate?.workspaceId ?? null,
    },
  );
  const apiUpdateRace = await runWorkspaceDeleteApiUpdateRace({
    keyId: apiUpdateRaceKeyId,
    workspaceId: apiUpdateRaceWorkspaceId,
  });
  assert(
    apiUpdateRace.requestWasBlocked &&
      apiUpdateRace.status === 404 &&
      apiUpdateRace.errorCode === "workspace_not_found" &&
      apiUpdateRace.remainingKeys === 1 &&
      apiUpdateRace.keyWorkspaceId === null &&
      apiUpdateRace.remainingWorkspaces === 0,
    "workspace_delete_api_key_update_race_returns_404_without_mutation",
    apiUpdateRace,
  );
  apiUpdateRaceWorkspaceId = "";

  await db.insert(apiKey).values({
    id: dashboardUpdateRaceKeyId,
    keyHash: dashboardUpdateRaceKeyHash,
    keyLast4: "dash",
    keyPrefix: "sk-agw-dashboard-race",
    name: "Dashboard workspace update race key",
    userId: ownerUserId,
    workspaceId: null,
  });
  const dashboardUpdateRaceWorkspace = await fetchJson("/workspaces", {
    body: JSON.stringify({
      name: `Dashboard workspace update race ${suffix}`,
      slug: `dashboard-update-race-${suffix.slice(0, 12)}`,
    }),
    headers: managementHeaders(),
    method: "POST",
  });
  dashboardUpdateRaceWorkspaceId = readString(
    readRecord(dashboardUpdateRaceWorkspace.body.data).id,
  );
  if (!dashboardUpdateRaceWorkspaceId) {
    throw new Error("Dashboard update race workspace creation failed");
  }
  const dashboardUpdateRace = await runWorkspaceDeleteApiUpdateRace({
    dashboardSession: { cookie, keyHash: dashboardUpdateRaceKeyHash },
    keyId: dashboardUpdateRaceKeyId,
    workspaceId: dashboardUpdateRaceWorkspaceId,
  });
  assert(
    dashboardUpdateRace.requestWasBlocked &&
      dashboardUpdateRace.status === 404 &&
      dashboardUpdateRace.errorCode === "workspace_not_found" &&
      dashboardUpdateRace.remainingKeys === 1 &&
      dashboardUpdateRace.keyWorkspaceId === null &&
      dashboardUpdateRace.remainingWorkspaces === 0,
    "dashboard_workspace_delete_api_key_update_race_returns_404_without_mutation",
    dashboardUpdateRace,
  );
  dashboardUpdateRaceWorkspaceId = "";
} catch (error) {
  assert(false, "workspace_members_runtime_unhandled_error", {
    message: error instanceof Error ? error.message : String(error),
  });
} finally {
  const cleanupMemberUserIds = [
    ...memberUserIds,
    authenticatedMemberUserId,
  ].filter(Boolean);
  await db
    .delete(apiKey)
    .where(
      inArray(apiKey.id, [
        activeKeyId,
        workspaceDeleteBlockerKeyId,
        authenticatedMemberKeyId,
        adminCreateFirstManagementKeyId,
        adminUpdateFirstKeyId,
        adminDowngradeFirstUpdateKeyId,
        memberCreateFirstRaceKeyId,
        raceKeyId,
        apiUpdateRaceKeyId,
        dashboardUpdateRaceKeyId,
      ]),
    )
    .catch(() => undefined);
  await db
    .delete(apiKey)
    .where(eq(apiKey.name, apiRaceKeyName))
    .catch(() => undefined);
  await db
    .delete(apiKey)
    .where(
      inArray(apiKey.name, [
        ...creatorAttributionKeyNames,
        adminCreateFirstManagementKeyName,
        ownerDelegatedAdminManagementKeyName,
        adminDowngradeFirstManagementKeyName,
        adminUpdateFirstKeyName,
        adminDowngradeFirstUpdateKeyName,
        memberCreateFirstRaceKeyName,
        memberRemoveFirstRaceKeyName,
      ]),
    )
    .catch(() => undefined);
  if (raceWorkspaceId) {
    await db
      .delete(workspace)
      .where(eq(workspace.id, raceWorkspaceId))
      .catch(() => undefined);
  }
  if (apiRaceWorkspaceId) {
    await db
      .delete(workspace)
      .where(eq(workspace.id, apiRaceWorkspaceId))
      .catch(() => undefined);
  }
  if (apiUpdateRaceWorkspaceId) {
    await db
      .delete(workspace)
      .where(eq(workspace.id, apiUpdateRaceWorkspaceId))
      .catch(() => undefined);
  }
  if (dashboardUpdateRaceWorkspaceId) {
    await db
      .delete(workspace)
      .where(eq(workspace.id, dashboardUpdateRaceWorkspaceId))
      .catch(() => undefined);
  }
  if (workspaceId) {
    await fetch(`${baseUrl}/workspaces/${workspaceId}`, {
      headers: managementHeaders(),
      method: "DELETE",
    }).catch(() => undefined);
  }
  if (cookie && managementKeyLocator) {
    const response = await fetch(`${baseUrl}/api/keys`, {
      body: JSON.stringify({ id: managementKeyLocator }),
      headers: { cookie, "content-type": "application/json" },
      method: "DELETE",
    }).catch(() => null);
    managementKeyDeleteStatus = response?.status ?? null;
  }
  await deleteFixtureUsers([...cleanupMemberUserIds, ownerUserId].filter(Boolean))
    .catch(() => undefined);

  const [remainingWorkspace] = await db
    .select({ value: count() })
    .from(workspace)
    .where(eq(workspace.slug, workspaceSlug));
  const [remainingKey] = await db
    .select({ value: count() })
    .from(apiKey)
    .where(eq(apiKey.id, activeKeyId));
  const [remainingAuthenticatedMemberKey] = await db
    .select({ value: count() })
    .from(apiKey)
    .where(eq(apiKey.name, authenticatedMemberKeyName));
  const [remainingRaceKeys] = await db
    .select({ value: count() })
    .from(apiKey)
    .where(
      inArray(apiKey.name, [
        adminCreateFirstManagementKeyName,
        ownerDelegatedAdminManagementKeyName,
        adminDowngradeFirstManagementKeyName,
        adminUpdateFirstKeyName,
        adminDowngradeFirstUpdateKeyName,
        memberCreateFirstRaceKeyName,
        memberRemoveFirstRaceKeyName,
      ]),
    );
  const [remainingCreatorAttributionKeys] = await db
    .select({ value: count() })
    .from(apiKey)
    .where(inArray(apiKey.name, creatorAttributionKeyNames));
  const [remainingMembers] = await db
    .select({ value: count() })
    .from(workspaceMember)
    .where(inArray(workspaceMember.userId, cleanupMemberUserIds));
  const [remainingInvites] = await db
    .select({ value: count() })
    .from(workspaceInvite)
    .where(eq(workspaceInvite.email, pendingInviteEmail));
  const [remainingUsers] = await db
    .select({ value: count() })
    .from(user)
    .where(inArray(user.id, cleanupMemberUserIds));
  const [remainingMemberWorkspaces] = authenticatedMemberUserId
    ? await db
        .select({ value: count() })
        .from(workspace)
        .where(eq(workspace.userId, authenticatedMemberUserId))
    : [{ value: 0 }];
  const [remainingOwner] = ownerUserId
    ? await db
        .select({ value: count() })
        .from(user)
        .where(eq(user.id, ownerUserId))
    : [{ value: 0 }];
  const sessionUserIds = [ownerUserId, authenticatedMemberUserId].filter(
    Boolean,
  );
  const [remainingSessions] = sessionUserIds.length > 0
    ? await db
        .select({ value: count() })
        .from(session)
        .where(inArray(session.userId, sessionUserIds))
    : [{ value: 0 }];
  const [remainingManagementKey] = managementKeyLocator
    ? await db
        .select({ value: count() })
        .from(apiKey)
        .where(eq(apiKey.keyHash, managementKeyLocator))
    : [{ value: 0 }];
  assert(
    remainingWorkspace?.value === 0 &&
      remainingKey?.value === 0 &&
      remainingAuthenticatedMemberKey?.value === 0 &&
      remainingCreatorAttributionKeys?.value === 0 &&
      remainingRaceKeys?.value === 0 &&
      remainingMembers?.value === 0 &&
      remainingInvites?.value === 0 &&
      remainingUsers?.value === 0 &&
      remainingMemberWorkspaces?.value === 0 &&
      remainingOwner?.value === 0 &&
      remainingSessions?.value === 0 &&
      remainingManagementKey?.value === 0 &&
      (managementKeyLocator === "" || managementKeyDeleteStatus === 200),
    "workspace_members_runtime_rows_are_removed",
    {
      api_keys: remainingKey?.value,
      authenticated_member_api_keys: remainingAuthenticatedMemberKey?.value,
      creator_attribution_api_keys: remainingCreatorAttributionKeys?.value,
      member_race_api_keys: remainingRaceKeys?.value,
      management_key_delete_status: managementKeyDeleteStatus,
      management_keys: remainingManagementKey?.value,
      invites: remainingInvites?.value,
      member_workspaces: remainingMemberWorkspaces?.value,
      members: remainingMembers?.value,
      owner_sessions: remainingSessions?.value,
      owners: remainingOwner?.value,
      users: remainingUsers?.value,
      workspaces: remainingWorkspace?.value,
    },
  );
}

const failed = assertions.filter((assertion) => !assertion.passed);
const result = {
  assertions,
  object: "workspace_members_runtime_smoke",
  ready: failed.length === 0,
  status: failed.length === 0 ? "passed" : "failed",
  summary: {
    failed_assertions: failed.length,
    passed_assertions: assertions.length - failed.length,
    total_assertions: assertions.length,
  },
};
process.stdout.write(
  `${emitJson ? JSON.stringify(result, null, 2) : result.status}\n`,
);
if (failed.length > 0) process.exitCode = 1;

function assert(passed: boolean, name: string, value?: unknown) {
  assertions.push({ name, passed, ...(value === undefined ? {} : { value }) });
}

function managementHeaders() {
  return {
    authorization: `Bearer ${managementKey}`,
    "content-type": "application/json",
  };
}

async function listMembers() {
  const result = await fetchJson(`/workspaces/${workspaceId}/members`, {
    headers: managementHeaders(),
  });
  return { ...result, members: readMembers(result.body.data) };
}

async function removeMembers(userIds: Array<string>) {
  return fetchJson(`/workspaces/${workspaceId}/members/remove`, {
    body: JSON.stringify({ user_ids: userIds }),
    headers: managementHeaders(),
    method: "POST",
  });
}

async function readSessionUserId(authCookie: string) {
  const session = await fetchJson("/api/auth/get-session", {
    headers: { cookie: authCookie },
  });
  const id = readString(readRecord(session.body.user).id);
  if (!session.response.ok || !id) throw new Error("session user unavailable");
  return id;
}

async function fetchJson(path: string, init?: RequestInit) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = readRecord(await response.json());
  return { body, response };
}

async function revokeDashboardKey(keyPublicId: string, assertionName: string) {
  const revoked = await fetchJson("/api/keys", {
    body: JSON.stringify({ id: keyPublicId }),
    headers: {
      cookie: authenticatedMemberCookie,
      "content-type": "application/json",
    },
    method: "DELETE",
  });
  assert(revoked.response.ok && revoked.body.deleted === true, assertionName, {
    status: revoked.response.status,
  });
}

async function runWorkspaceMemberKeyRemovalRace(input: {
  first: "create" | "remove";
  keyName: string;
  memberCookie: string;
  memberUserId: string;
  workspaceId: string;
}) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");

  const locker = new Client({ connectionString });
  const observer = new Client({ connectionString });
  let committed = false;
  let createPromise: ReturnType<typeof fetchJson> | null = null;
  let removePromise: ReturnType<typeof removeMembers> | null = null;
  await Promise.all([locker.connect(), observer.connect()]);

  try {
    await locker.query("BEGIN");
    const lockerBackend = await locker.query<{ pid: number }>(
      "SELECT pg_backend_pid() AS pid",
    );
    const lockerPid = lockerBackend.rows[0]?.pid;
    if (!lockerPid) throw new Error("workspace member locker pid unavailable");
    const lockedMembership = await locker.query(
      `SELECT "id"
         FROM "workspace_member"
        WHERE "workspace_id" = $1 AND "user_id" = $2
        FOR UPDATE`,
      [input.workspaceId, input.memberUserId],
    );
    if (lockedMembership.rowCount !== 1) {
      throw new Error("workspace member race row unavailable");
    }

    const createRequest = () =>
      fetchJson("/api/keys", {
        body: JSON.stringify({
          name: input.keyName,
          workspaceId: input.workspaceId,
        }),
        headers: {
          cookie: input.memberCookie,
          "content-type": "application/json",
        },
        method: "POST",
      });
    const removeRequest = () => removeMembers([input.memberUserId]);
    if (input.first === "create") {
      createPromise = createRequest();
      const firstBlockEvidence = await waitForBlockedWorkspaceMemberRequests(
        observer,
        lockerPid,
        1,
      );
      removePromise = removeRequest();
      const bothBlockEvidence = await waitForBlockedWorkspaceMemberRequests(
        observer,
        lockerPid,
        2,
      );
      await locker.query("COMMIT");
      committed = true;
      return readWorkspaceMemberRaceResult(
        await createPromise,
        await removePromise,
        input,
        firstBlockEvidence,
        bothBlockEvidence,
      );
    }

    removePromise = removeRequest();
    const firstBlockEvidence = await waitForBlockedWorkspaceMemberRequests(
      observer,
      lockerPid,
      1,
    );
    createPromise = createRequest();
    const bothBlockEvidence = await waitForBlockedWorkspaceMemberRequests(
      observer,
      lockerPid,
      2,
    );
    await locker.query("COMMIT");
    committed = true;
    return readWorkspaceMemberRaceResult(
      await createPromise,
      await removePromise,
      input,
      firstBlockEvidence,
      bothBlockEvidence,
    );
  } finally {
    if (!committed) {
      await locker.query("ROLLBACK").catch(() => undefined);
    }
    const startedRequests = [createPromise, removePromise].filter(
      (request): request is ReturnType<typeof fetchJson> => Boolean(request),
    );
    await Promise.allSettled(startedRequests);
    await Promise.all([locker.end(), observer.end()]);
  }
}

async function runWorkspaceActorDowngradeRoleRace(input: {
  actorUserId: string;
  first: "downgrade" | "update";
  ownerUserId: string;
  targetUserId: string;
  workspaceId: string;
}) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");

  const promoted = await updateOpenRouterWorkspaceMemberRoleForUser(
    input.ownerUserId,
    input.workspaceId,
    input.actorUserId,
    "admin",
  );
  if (!promoted || !("data" in promoted) || promoted.data.role !== "admin") {
    throw new Error("workspace actor could not be promoted before role race");
  }

  const locker = new Client({ connectionString });
  const observer = new Client({ connectionString });
  let committed = false;
  let updatePromise: ReturnType<
    typeof updateOpenRouterWorkspaceMemberRoleForUser
  > | null = null;
  let downgradePromise: ReturnType<
    typeof updateOpenRouterWorkspaceMemberRoleForUser
  > | null = null;
  await Promise.all([locker.connect(), observer.connect()]);

  try {
    await locker.query("BEGIN");
    const lockerBackend = await locker.query<{ pid: number }>(
      "SELECT pg_backend_pid() AS pid",
    );
    const lockerPid = lockerBackend.rows[0]?.pid;
    if (!lockerPid) throw new Error("workspace actor locker pid unavailable");
    const lockedActor = await locker.query(
      `SELECT "id"
         FROM "workspace_member"
        WHERE "workspace_id" = $1 AND "user_id" = $2
        FOR UPDATE`,
      [input.workspaceId, input.actorUserId],
    );
    if (lockedActor.rowCount !== 1) {
      throw new Error("workspace actor race row unavailable");
    }

    const updateRequest = () =>
      updateOpenRouterWorkspaceMemberRoleForUser(
        input.actorUserId,
        input.workspaceId,
        input.targetUserId,
        "admin",
      );
    const downgradeRequest = () =>
      updateOpenRouterWorkspaceMemberRoleForUser(
        input.ownerUserId,
        input.workspaceId,
        input.actorUserId,
        "member",
      );

    if (input.first === "update") {
      updatePromise = updateRequest();
    } else {
      downgradePromise = downgradeRequest();
    }
    const firstBlockEvidence = await waitForBlockedWorkspaceMemberRequests(
      observer,
      lockerPid,
      1,
    );
    if (input.first === "update") {
      downgradePromise = downgradeRequest();
    } else {
      updatePromise = updateRequest();
    }
    const bothBlockEvidence = await waitForBlockedWorkspaceMemberRequests(
      observer,
      lockerPid,
      2,
    );
    await locker.query("COMMIT");
    committed = true;

    const updated = await updatePromise;
    const downgraded = await downgradePromise;
    const memberships = await db
      .select({ role: workspaceMember.role, userId: workspaceMember.userId })
      .from(workspaceMember)
      .where(
        and(
          eq(workspaceMember.workspaceId, input.workspaceId),
          inArray(workspaceMember.userId, [
            input.actorUserId,
            input.targetUserId,
          ]),
        ),
      );

    return {
      actorRole:
        memberships.find((row) => row.userId === input.actorUserId)?.role ??
        null,
      bothRequestsBlocked: bothBlockEvidence.observed,
      downgradeStatus:
        downgraded && "error" in downgraded
          ? (downgraded.status ?? 400)
          : 200,
      first: input.first,
      firstRequestBlocked: firstBlockEvidence.observed,
      targetRole:
        memberships.find((row) => row.userId === input.targetUserId)?.role ??
        null,
      updateError: updated && "error" in updated ? updated.error : "",
      updateStatus:
        updated && "error" in updated ? (updated.status ?? 400) : 200,
    };
  } finally {
    if (!committed) {
      await locker.query("ROLLBACK").catch(() => undefined);
    }
    const startedRequests: Array<Promise<unknown>> = [];
    if (updatePromise) startedRequests.push(updatePromise);
    if (downgradePromise) startedRequests.push(downgradePromise);
    await Promise.allSettled(startedRequests);
    await Promise.all([locker.end(), observer.end()]);
  }
}

async function runWorkspaceAdminDowngradeKeyRace(input: {
  first: "create" | "downgrade";
  keyName: string;
  keyPublicId?: string;
  memberCookie: string;
  memberUserId: string;
  operation?: "create" | "promote";
  ownerUserId: string;
  workspaceId: string;
}) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");

  const locker = new Client({ connectionString });
  const observer = new Client({ connectionString });
  let committed = false;
  let createPromise: ReturnType<typeof fetchJson> | null = null;
  let downgradePromise: ReturnType<
    typeof updateOpenRouterWorkspaceMemberRoleForUser
  > | null = null;
  await Promise.all([locker.connect(), observer.connect()]);

  try {
    await locker.query("BEGIN");
    const lockerBackend = await locker.query<{ pid: number }>(
      "SELECT pg_backend_pid() AS pid",
    );
    const lockerPid = lockerBackend.rows[0]?.pid;
    if (!lockerPid) throw new Error("workspace member locker pid unavailable");
    const lockedMembership = await locker.query(
      `SELECT "id"
         FROM "workspace_member"
        WHERE "workspace_id" = $1 AND "user_id" = $2
        FOR UPDATE`,
      [input.workspaceId, input.memberUserId],
    );
    if (lockedMembership.rowCount !== 1) {
      throw new Error("workspace admin race row unavailable");
    }

    const createRequest = () => {
      const promote = input.operation === "promote";
      return fetchJson("/api/keys", {
        body: JSON.stringify(
          promote
            ? {
                allowedModels: "",
                canManageKeys: true,
                id: input.keyPublicId,
              }
            : {
                canManageKeys: true,
                name: input.keyName,
                workspaceId: input.workspaceId,
              },
        ),
        headers: {
          cookie: input.memberCookie,
          "content-type": "application/json",
        },
        method: promote ? "PATCH" : "POST",
      });
    };
    const downgradeRequest = () =>
      updateOpenRouterWorkspaceMemberRoleForUser(
        input.ownerUserId,
        input.workspaceId,
        input.memberUserId,
        "member",
      );

    if (input.first === "create") {
      createPromise = createRequest();
      const firstBlockEvidence = await waitForBlockedWorkspaceMemberRequests(
        observer,
        lockerPid,
        1,
      );
      downgradePromise = downgradeRequest();
      const bothBlockEvidence = await waitForBlockedWorkspaceMemberRequests(
        observer,
        lockerPid,
        2,
      );
      await locker.query("COMMIT");
      committed = true;
      return readWorkspaceAdminDowngradeKeyRaceResult(
        await createPromise,
        await downgradePromise,
        input,
        firstBlockEvidence,
        bothBlockEvidence,
      );
    }

    downgradePromise = downgradeRequest();
    const firstBlockEvidence = await waitForBlockedWorkspaceMemberRequests(
      observer,
      lockerPid,
      1,
    );
    createPromise = createRequest();
    const bothBlockEvidence = await waitForBlockedWorkspaceMemberRequests(
      observer,
      lockerPid,
      2,
    );
    await locker.query("COMMIT");
    committed = true;
    return readWorkspaceAdminDowngradeKeyRaceResult(
      await createPromise,
      await downgradePromise,
      input,
      firstBlockEvidence,
      bothBlockEvidence,
    );
  } finally {
    if (!committed) {
      await locker.query("ROLLBACK").catch(() => undefined);
    }
    const startedRequests: Array<Promise<unknown>> = [];
    if (createPromise) startedRequests.push(createPromise);
    if (downgradePromise) startedRequests.push(downgradePromise);
    await Promise.allSettled(startedRequests);
    await Promise.all([locker.end(), observer.end()]);
  }
}

async function readWorkspaceAdminDowngradeKeyRaceResult(
  created: Awaited<ReturnType<typeof fetchJson>>,
  downgraded: Awaited<
    ReturnType<typeof updateOpenRouterWorkspaceMemberRoleForUser>
  >,
  input: {
    first: "create" | "downgrade";
    keyName: string;
    keyPublicId?: string;
    memberUserId: string;
    operation?: "create" | "promote";
    workspaceId: string;
  },
  firstBlockEvidence: Awaited<
    ReturnType<typeof waitForBlockedWorkspaceMemberRequests>
  >,
  bothBlockEvidence: Awaited<
    ReturnType<typeof waitForBlockedWorkspaceMemberRequests>
  >,
) {
  const [keyRow] = await db
    .select({
      canManageKeys: apiKey.canManageKeys,
      id: apiKey.id,
    })
    .from(apiKey)
    .where(eq(apiKey.name, input.keyName))
    .limit(1);
  const [keyCount] = await db
    .select({ value: count() })
    .from(apiKey)
    .where(eq(apiKey.name, input.keyName));
  const [membership] = await db
    .select({ role: workspaceMember.role })
    .from(workspaceMember)
    .where(
      and(
        eq(workspaceMember.workspaceId, input.workspaceId),
        eq(workspaceMember.userId, input.memberUserId),
      ),
    )
    .limit(1);

  return {
    bothBlockWaiters: bothBlockEvidence.waiters,
    bothRequestsBlocked: bothBlockEvidence.observed,
    createCode: readString(created.body.code),
    createStatus: created.response.status,
    downgradeError:
      downgraded && "error" in downgraded ? downgraded.error : "",
    downgradeStatus:
      downgraded && "error" in downgraded ? (downgraded.status ?? 400) : 200,
    first: input.first,
    firstBlockWaiters: firstBlockEvidence.waiters,
    firstRequestBlocked: firstBlockEvidence.observed,
    keyCanManageKeys: keyRow?.canManageKeys ?? null,
    keyCount: keyCount?.value ?? -1,
    keyInternalId: keyRow?.id ?? "",
    keyPublicId: readString(created.body.id) || input.keyPublicId || "",
    memberRole: membership?.role ?? null,
  };
}

async function waitForBlockedWorkspaceMemberRequests(
  client: Client,
  lockerPid: number,
  minimum: number,
) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const result = await client.query<{
      blockers: Array<number>;
      pid: number;
      query: string;
      wait_event: string | null;
      wait_event_type: string | null;
    }>(
      `WITH RECURSIVE waiters(pid) AS (
         SELECT activity.pid
           FROM pg_stat_activity AS activity
          WHERE $1 = ANY(pg_blocking_pids(activity.pid))
         UNION
         SELECT activity.pid
           FROM pg_stat_activity AS activity
           JOIN waiters
             ON waiters.pid = ANY(pg_blocking_pids(activity.pid))
       )
       SELECT activity.pid,
              activity.wait_event_type,
              activity.wait_event,
              activity.query,
              pg_blocking_pids(activity.pid) AS blockers
         FROM waiters
         JOIN pg_stat_activity AS activity USING (pid)
        WHERE activity.state = 'active'
          AND activity.wait_event_type = 'Lock'
        ORDER BY activity.pid`,
      [lockerPid],
    );
    if (result.rows.length >= minimum) {
      return { observed: true, waiters: result.rows };
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const diagnostic = await client.query<{
    blockers: Array<number>;
    pid: number;
    query: string;
    state: string;
    wait_event: string | null;
    wait_event_type: string | null;
  }>(
    `SELECT activity.pid,
            activity.state,
            activity.wait_event_type,
            activity.wait_event,
            activity.query,
            pg_blocking_pids(activity.pid) AS blockers
       FROM pg_stat_activity AS activity
      WHERE cardinality(pg_blocking_pids(activity.pid)) > 0
         OR lower(activity.query) LIKE '%workspace_member%'
      ORDER BY activity.pid`,
  );
  return { observed: false, waiters: diagnostic.rows };
}

async function readWorkspaceMemberRaceResult(
  created: Awaited<ReturnType<typeof fetchJson>>,
  removed: Awaited<ReturnType<typeof removeMembers>>,
  input: {
    first: "create" | "remove";
    keyName: string;
    memberUserId: string;
    workspaceId: string;
  },
  firstBlockEvidence: Awaited<
    ReturnType<typeof waitForBlockedWorkspaceMemberRequests>
  >,
  bothBlockEvidence: Awaited<
    ReturnType<typeof waitForBlockedWorkspaceMemberRequests>
  >,
) {
  const keyPublicId = readString(created.body.id);
  const removeError = readRecord(removed.body.error);
  const [keyRow] = await db
    .select({
      id: apiKey.id,
      userId: apiKey.userId,
      workspaceId: apiKey.workspaceId,
    })
    .from(apiKey)
    .where(eq(apiKey.name, input.keyName))
    .limit(1);
  const [keyCount] = await db
    .select({ value: count() })
    .from(apiKey)
    .where(eq(apiKey.name, input.keyName));
  const [membership] = await db
    .select({ id: workspaceMember.id })
    .from(workspaceMember)
    .where(
      and(
        eq(workspaceMember.workspaceId, input.workspaceId),
        eq(workspaceMember.userId, input.memberUserId),
      ),
    )
    .limit(1);

  return {
    bothBlockWaiters: bothBlockEvidence.waiters,
    bothRequestsBlocked: bothBlockEvidence.observed,
    createCode: readString(created.body.code),
    createStatus: created.response.status,
    first: input.first,
    firstBlockWaiters: firstBlockEvidence.waiters,
    firstRequestBlocked: firstBlockEvidence.observed,
    keyCount: keyCount?.value ?? -1,
    keyInternalId: keyRow?.id ?? "",
    keyPublicId,
    keyUserId: keyRow?.userId ?? null,
    keyWorkspaceId: keyRow?.workspaceId ?? null,
    membershipPreserved: Boolean(membership),
    removeErrorCode: readString(removeError.code),
    removeErrorMessage: readString(removeError.message),
    removeStatus: removed.response.status,
    removedCount: removed.body.removed_count ?? null,
  };
}

function readMembers(value: unknown): Array<Member> {
  return Array.isArray(value)
    ? value.filter(
        (member): member is Member =>
          Boolean(member) && typeof member === "object",
      )
    : [];
}

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function readNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

async function runWorkspaceDeleteInsertRace(input: {
  keyId: string;
  userId: string;
  workspaceId: string;
}) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");

  const deleter = new Client({ connectionString });
  const inserter = new Client({ connectionString });
  let insertErrorCode = "";
  let insertErrorConstraint = "";
  let insertWasBlocked = false;

  await Promise.all([deleter.connect(), inserter.connect()]);
  try {
    await deleter.query("BEGIN");
    await deleter.query(
      'SELECT "id" FROM "workspace" WHERE "id" = $1 FOR UPDATE',
      [input.workspaceId],
    );
    await deleter.query('DELETE FROM "workspace" WHERE "id" = $1', [
      input.workspaceId,
    ]);
    const backend = await inserter.query<{ pid: number }>(
      "SELECT pg_backend_pid() AS pid",
    );
    const insertBackendPid = backend.rows[0]?.pid;
    if (!insertBackendPid) throw new Error("insert backend pid unavailable");

    const pendingInsert = inserter
      .query(
        `INSERT INTO "api_key"
          ("id", "name", "key_hash", "key_prefix", "key_last4", "user_id", "workspace_id")
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          input.keyId,
          "Workspace delete race key",
          createHash("sha256").update(input.keyId).digest("hex"),
          "sk-agw-race",
          "race",
          input.userId,
          input.workspaceId,
        ],
      )
      .catch((error: unknown) => {
        insertErrorCode = readString(readRecord(error).code);
        insertErrorConstraint = readString(readRecord(error).constraint);
      });

    insertWasBlocked = await waitForBlockedInsert(deleter, insertBackendPid);
    await deleter.query("COMMIT");
    await pendingInsert;
  } catch (error) {
    await deleter.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await Promise.all([deleter.end(), inserter.end()]);
  }

  const [remainingWorkspace] = await db
    .select({ value: count() })
    .from(workspace)
    .where(eq(workspace.id, input.workspaceId));
  const [remainingKey] = await db
    .select({ value: count() })
    .from(apiKey)
    .where(eq(apiKey.id, input.keyId));

  return {
    insertErrorCode,
    insertErrorConstraint,
    insertWasBlocked,
    remainingKeys: remainingKey?.value ?? -1,
    remainingWorkspaces: remainingWorkspace?.value ?? -1,
  };
}

async function waitForBlockedInsert(client: Client, backendPid: number) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const result = await client.query<{ blockers: Array<number> }>(
      "SELECT pg_blocking_pids($1) AS blockers",
      [backendPid],
    );
    if ((result.rows[0]?.blockers.length ?? 0) > 0) return true;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return false;
}

async function runWorkspaceDeleteApiCreateRace(input: {
  keyName: string;
  workspaceId: string;
}) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");

  const deleter = new Client({ connectionString });
  await deleter.connect();
  let requestWasBlocked = false;

  try {
    await deleter.query("BEGIN");
    await deleter.query(
      'SELECT "id" FROM "workspace" WHERE "id" = $1 FOR UPDATE',
      [input.workspaceId],
    );
    await deleter.query('DELETE FROM "workspace" WHERE "id" = $1', [
      input.workspaceId,
    ]);

    const pendingRequest = fetchJson("/api/v1/keys", {
      body: JSON.stringify({
        name: input.keyName,
        workspace_id: input.workspaceId,
      }),
      headers: managementHeaders(),
      method: "POST",
    });
    requestWasBlocked = await waitForBlockedApiKeyInsert(deleter);
    await deleter.query("COMMIT");
    const result = await pendingRequest;
    const error = readRecord(result.body.error);
    const [remainingWorkspace] = await db
      .select({ value: count() })
      .from(workspace)
      .where(eq(workspace.id, input.workspaceId));
    const [remainingKey] = await db
      .select({ value: count() })
      .from(apiKey)
      .where(eq(apiKey.name, input.keyName));

    return {
      errorCode: readString(error.code),
      remainingKeys: remainingKey?.value ?? -1,
      remainingWorkspaces: remainingWorkspace?.value ?? -1,
      requestWasBlocked,
      status: result.response.status,
    };
  } catch (error) {
    await deleter.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await deleter.end();
  }
}

async function waitForBlockedApiKeyInsert(client: Client) {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const result = await client.query<{ blocked: boolean }>(`
      SELECT EXISTS (
        SELECT 1
        FROM pg_stat_activity AS activity
        WHERE activity.datname = current_database()
          AND pg_backend_pid() = ANY(pg_blocking_pids(activity.pid))
      ) AS blocked
    `);
    if (result.rows[0]?.blocked) return true;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return false;
}

async function runWorkspaceDeleteApiUpdateRace(input: {
  dashboardSession?: { cookie: string; keyHash: string };
  keyId: string;
  workspaceId: string;
}) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");

  const deleter = new Client({ connectionString });
  await deleter.connect();
  let requestWasBlocked = false;

  try {
    await deleter.query("BEGIN");
    await deleter.query(
      'SELECT "id" FROM "workspace" WHERE "id" = $1 FOR UPDATE',
      [input.workspaceId],
    );
    await deleter.query('DELETE FROM "workspace" WHERE "id" = $1', [
      input.workspaceId,
    ]);

    const pendingRequest = fetchJson(
      input.dashboardSession ? "/api/keys" : "/api/v1/keys",
      {
        body: JSON.stringify({
          id: input.dashboardSession?.keyHash ?? input.keyId,
          workspace_id: input.workspaceId,
        }),
        headers: input.dashboardSession
          ? {
              cookie: input.dashboardSession.cookie,
              "content-type": "application/json",
            }
          : managementHeaders(),
        method: "PATCH",
      },
    );
    requestWasBlocked = await waitForBlockedApiKeyInsert(deleter);
    await deleter.query("COMMIT");
    const result = await pendingRequest;
    const errorCode = input.dashboardSession
      ? readString(result.body.code)
      : readString(readRecord(result.body.error).code);
    const [remainingWorkspace] = await db
      .select({ value: count() })
      .from(workspace)
      .where(eq(workspace.id, input.workspaceId));
    const [remainingKey] = await db
      .select({ id: apiKey.id, workspaceId: apiKey.workspaceId })
      .from(apiKey)
      .where(eq(apiKey.id, input.keyId));

    return {
      errorCode,
      keyWorkspaceId: remainingKey?.workspaceId ?? null,
      remainingKeys: remainingKey?.id === input.keyId ? 1 : 0,
      remainingWorkspaces: remainingWorkspace?.value ?? -1,
      requestWasBlocked,
      status: result.response.status,
    };
  } catch (error) {
    await deleter.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await deleter.end();
  }
}
