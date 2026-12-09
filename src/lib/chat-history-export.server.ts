import { and, asc, desc, eq, inArray, isNull, or } from 'drizzle-orm'

import { db } from '#/db'
import { chatRoom, workspace, workspaceMember } from '#/db/schema'
import { normalizeChatToolCalls } from '#/lib/chat/tool-calls'
import { API_ERROR_CODES, apiErrorResponse } from '#/lib/http-json'
import { readCurrentSession } from '#/lib/session.server'
import { WORKSPACE_ROLES } from '#/lib/workspaces.server'

type StoredRoomRow = Pick<
  typeof chatRoom.$inferSelect,
  | 'createdAt'
  | 'deletedAt'
  | 'id'
  | 'messagesJson'
  | 'modelIds'
  | 'title'
  | 'updatedAt'
  | 'userId'
  | 'workspaceId'
>

export type ChatHistoryExport = {
  account: { user_id: string }
  exported_at: string
  object: 'chat_history_export'
  scopes: Array<{
    rooms: Array<{
      created_at: string
      id: string
      messages: Array<Record<string, unknown>>
      model_ids: Array<string>
      model_instances?: Array<{ id: string; modelId: string }>
      title: string
      updated_at: string
    }>
    scope: { id: 'personal'; type: 'personal' } | { id: string; type: 'workspace' }
  }>
  storage_policy: {
    includes_active_saved_rooms: true
    includes_api_keys: false
    includes_authorization_headers: false
    includes_deleted_rooms: false
  }
  summary: { room_count: number; scope_count: number }
  version: 1
}

export async function exportChatHistoryForCurrentAccount(
  exportedAt = new Date(),
): Promise<ChatHistoryExport | Response> {
  const session = await readCurrentSession()

  if (!session) {
    return apiErrorResponse(API_ERROR_CODES.unauthorized, 'Unauthorized', 401)
  }

  const userId = session.user.id
  const memberJoin = and(
    eq(workspaceMember.workspaceId, workspace.id),
    eq(workspaceMember.userId, userId),
    inArray(workspaceMember.role, WORKSPACE_ROLES),
  )
  const accessibleWorkspaceRows = await db
    .select({ id: workspace.id })
    .from(workspace)
    .leftJoin(workspaceMember, memberJoin)
    .where(
      or(eq(workspace.userId, userId), eq(workspaceMember.userId, userId)),
    )
  const accessibleWorkspaceIds = Array.from(
    new Set(accessibleWorkspaceRows.map(({ id }) => id)),
  ).sort()
  const accessibleScope =
    accessibleWorkspaceIds.length === 0
      ? isNull(chatRoom.workspaceId)
      : or(
          isNull(chatRoom.workspaceId),
          inArray(chatRoom.workspaceId, accessibleWorkspaceIds),
        )

  const rows = await db
    .select({
      createdAt: chatRoom.createdAt,
      deletedAt: chatRoom.deletedAt,
      id: chatRoom.id,
      messagesJson: chatRoom.messagesJson,
      modelIds: chatRoom.modelIds,
      title: chatRoom.title,
      updatedAt: chatRoom.updatedAt,
      userId: chatRoom.userId,
      workspaceId: chatRoom.workspaceId,
    })
    .from(chatRoom)
    .where(
      and(
        eq(chatRoom.userId, userId),
        isNull(chatRoom.deletedAt),
        accessibleScope,
      ),
    )
    .orderBy(asc(chatRoom.workspaceId), desc(chatRoom.updatedAt), asc(chatRoom.id))

  return buildChatHistoryExport({
    accessibleWorkspaceIds,
    exportedAt,
    rows,
    userId,
  })
}

function buildChatHistoryExport(input: {
  accessibleWorkspaceIds: Array<string>
  exportedAt: Date
  rows: Array<StoredRoomRow>
  userId: string
}): ChatHistoryExport {
  const accessibleWorkspaceIds = Array.from(
    new Set(input.accessibleWorkspaceIds),
  ).sort()
  const allowedWorkspaceIds = new Set(accessibleWorkspaceIds)
  const activeRooms = input.rows.filter(
    (row) =>
      row.userId === input.userId &&
      row.deletedAt === null &&
      (row.workspaceId === null || allowedWorkspaceIds.has(row.workspaceId)),
  )
  const scopes: ChatHistoryExport['scopes'] = [
    {
      rooms: roomsForScope(activeRooms, null),
      scope: { id: 'personal', type: 'personal' },
    },
    ...accessibleWorkspaceIds.map((workspaceId) => ({
      rooms: roomsForScope(activeRooms, workspaceId),
      scope: { id: workspaceId, type: 'workspace' as const },
    })),
  ]

  return {
    account: { user_id: input.userId },
    exported_at: input.exportedAt.toISOString(),
    object: 'chat_history_export',
    scopes,
    storage_policy: {
      includes_active_saved_rooms: true,
      includes_api_keys: false,
      includes_authorization_headers: false,
      includes_deleted_rooms: false,
    },
    summary: {
      room_count: scopes.reduce((total, scope) => total + scope.rooms.length, 0),
      scope_count: scopes.length,
    },
    version: 1,
  }
}

function roomsForScope(rows: Array<StoredRoomRow>, workspaceId: string | null) {
  return rows
    .filter((row) => row.workspaceId === workspaceId)
    .sort(
      (left, right) =>
        right.updatedAt.getTime() - left.updatedAt.getTime() ||
        left.id.localeCompare(right.id),
    )
    .map((row) => ({
      created_at: row.createdAt.toISOString(),
      id: row.id,
      messages: readStoredMessages(row.messagesJson),
      ...readStoredModelSelection(row.modelIds),
      title: row.title,
      updated_at: row.updatedAt.toISOString(),
    }))
}

function readStoredMessages(value: string): Array<Record<string, unknown>> {
  const parsed = parseJson(value)
  if (!Array.isArray(parsed)) return []

  return parsed.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return []
    const record = item as Record<string, unknown>
    const id = readString(record.id, 160)
    const role =
      record.role === 'assistant' ||
      record.role === 'system' ||
      record.role === 'user'
        ? record.role
        : null
    const content = typeof record.content === 'string' ? record.content : ''
    const toolCalls = normalizeChatToolCalls(
      record.toolCalls ?? record.tool_calls,
    )
    if (!id || !role || (!content && toolCalls.length === 0)) return []

    const message: Record<string, unknown> = {
      content,
      createdAt: readDateString(record.createdAt),
      id,
      role,
    }
    const generationId = readString(record.generationId, 200)
    const modelId = readString(record.modelId, 160)
    const modelInstanceId = readString(record.modelInstanceId, 160)
    if (generationId && /^[\w./:-]+$/.test(generationId)) {
      message.generationId = generationId
    }
    if (modelId) message.modelId = modelId
    if (modelInstanceId) message.modelInstanceId = modelInstanceId
    if (
      record.status === 'error' ||
      record.status === 'pending' ||
      record.status === 'sent'
    ) {
      message.status = record.status
    }
    if (
      typeof record.totalTokens === 'number' &&
      Number.isSafeInteger(record.totalTokens) &&
      record.totalTokens >= 0
    ) {
      message.totalTokens = record.totalTokens
    }
    if (toolCalls.length > 0) message.toolCalls = toolCalls
    return [message]
  })
}

function readStoredModelSelection(value: string) {
  const parsed = parseJson(value)
  if (Array.isArray(parsed)) {
    return { model_ids: readStringArray(parsed, 4) }
  }
  if (!parsed || typeof parsed !== 'object') return { model_ids: [] }
  const record = parsed as Record<string, unknown>
  if (record.version !== 1) return { model_ids: [] }
  const modelIds = readStringArray(record.modelIds, 4)
  const modelIdSet = new Set(modelIds)
  const modelInstances = Array.isArray(record.modelInstances)
    ? record.modelInstances.flatMap((item) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return []
        const instance = item as Record<string, unknown>
        const id = readString(instance.id, 160)
        const modelId = readString(instance.modelId, 160)
        return id && modelId && modelIdSet.has(modelId) ? [{ id, modelId }] : []
      })
    : []
  return {
    model_ids: modelIds,
    ...(modelInstances.length > 0 ? { model_instances: modelInstances } : {}),
  }
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function readString(value: unknown, maxLength: number) {
  return typeof value === 'string' && value.trim()
    ? value.trim().slice(0, maxLength)
    : null
}

function readStringArray(value: unknown, maxItems: number) {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => readString(item, 160))
    .filter((item): item is string => item !== null)
    .slice(0, maxItems)
}

function readDateString(value: unknown) {
  if (typeof value !== 'string') return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}
