import { eq, inArray } from 'drizzle-orm'

import { db } from '#/db'
import { user, workspace, workspaceMember } from '#/db/schema'
import { ensureDefaultWorkspaceForUser } from '#/lib/workspaces.server'

type UserRow = typeof user.$inferSelect

export type OpenRouterOrganizationMember = {
  email: string
  first_name: string | null
  id: string
  last_name: string | null
  role: 'org:admin' | 'org:member'
}

export async function listOpenRouterOrganizationMembersForUser(
  userId: string,
  input: { limit?: number; offset?: number } = {},
) {
  await ensureDefaultWorkspaceForUser(userId)

  const { memberUserIds, roleByUserId } = await selectOrganizationMemberUserIds(userId)
  const limit = clampInteger(input.limit ?? 50, 1, 100)
  const offset = Math.max(0, input.offset ?? 0)

  if (memberUserIds.length === 0) {
    return { data: [], has_more: false, limit, offset, total_count: 0 }
  }

  const rows = await db
    .select()
    .from(user)
    .where(inArray(user.id, memberUserIds))
  const page = rows.slice(offset, offset + limit)

  return {
    data: page.map((row) =>
      formatOrganizationMember(row, userId, roleByUserId.get(row.id)),
    ),
    has_more: offset + page.length < rows.length,
    limit,
    offset,
    total_count: rows.length,
  }
}

export function splitDisplayNameForTest(name: string | null | undefined) {
  return splitDisplayName(name)
}

async function selectOrganizationMemberUserIds(ownerUserId: string) {
  const ownedWorkspaces = await db
    .select({ id: workspace.id })
    .from(workspace)
    .where(eq(workspace.userId, ownerUserId))

  const workspaceIds = ownedWorkspaces.map((row) => row.id)
  const roleByUserId = new Map<string, string>()

  if (workspaceIds.length === 0) {
    return { memberUserIds: [ownerUserId], roleByUserId }
  }

  const rows = await db
    .select({ role: workspaceMember.role, userId: workspaceMember.userId })
    .from(workspaceMember)
    .where(inArray(workspaceMember.workspaceId, workspaceIds))

  for (const row of rows) {
    // A user may appear in multiple owned workspaces; the first stored role
    // wins for this owner-scoped listing.
    if (!roleByUserId.has(row.userId)) roleByUserId.set(row.userId, row.role)
  }

  // Workspace members may contain external directory ids before those users
  // exist locally. Keep them out of this endpoint until an identity connector
  // can supply the required email/name fields from OpenRouter's contract.
  const memberUserIds = [ownerUserId, ...rows.map((row) => row.userId)].filter(
    (value, index, values) => values.indexOf(value) === index,
  )

  return { memberUserIds, roleByUserId }
}

function formatOrganizationMember(
  row: UserRow,
  ownerUserId: string,
  storedRole: string | undefined,
): OpenRouterOrganizationMember {
  const name = splitDisplayName(row.name)

  // The workspace owner is the implicit super-admin; everyone else reflects
  // their persisted workspace_member.role, normalized to OpenRouter's org: form.
  const role: OpenRouterOrganizationMember['role'] =
    row.id === ownerUserId || storedRole === 'admin' || storedRole === 'owner'
      ? 'org:admin'
      : 'org:member'

  return {
    email: row.email,
    first_name: name.firstName,
    id: row.id,
    last_name: name.lastName,
    role,
  }
}

function splitDisplayName(name: string | null | undefined) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)

  if (parts.length === 0) {
    return { firstName: null, lastName: null }
  }

  if (parts.length === 1) {
    return { firstName: parts[0], lastName: null }
  }

  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  }
}

function clampInteger(value: number, min: number, max: number) {
  return Number.isSafeInteger(value) ? Math.min(max, Math.max(min, value)) : min
}
