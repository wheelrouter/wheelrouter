import { parseModelInstances, type ChatModelInstance } from '#/lib/chat/model-instances'
import { readChatMessageMetadata, type ChatMessageMetadata } from './chat/message-metadata'
import { and, desc, eq, isNull, lt } from 'drizzle-orm'

import { db } from '#/db'
import { chatRoom } from '#/db/schema'
import {
  API_ERROR_CODES,
  apiErrorResponse,
} from '#/lib/http-json'
import { readCurrentSession } from '#/lib/session.server'
import { resolveWorkspaceRoleForUser } from '#/lib/workspaces.server'
import {
  normalizeChatToolCalls,
  type ChatToolCall,
} from '#/lib/chat/tool-calls'

const maxRoomsPerSync = 20
const maxMessagesPerRoom = 80
const maxModelsPerRoom = 4
const maxContentLength = 8_000

type ChatRoomInput = {
  id?: unknown
  messages?: unknown
  modelIds?: unknown
  modelInstances?: unknown
  title?: unknown
  updatedAt?: unknown
}

type ChatRoomMessage = ChatMessageMetadata & {
  content: string
  createdAt: string
  id: string
  modelId?: string
  modelInstanceId?: string
  role: 'assistant' | 'system' | 'user'
  status?: 'error' | 'pending' | 'sent'
  toolCalls?: Array<ChatToolCall>
}

export type SyncedChatRoom = {
  id: string
  messages: Array<ChatRoomMessage>
  modelIds: Array<string>
  modelInstances?: ChatModelInstance[]
  title: string
  updatedAt: string
}

export type ChatRoomsListResponse = {
  object: 'chat_room_list'
  rooms: Array<SyncedChatRoom>
  sync_policy: ChatRoomSyncPolicy
}

export type ChatRoomsSyncResponse = {
  object: 'chat_room_sync_receipt'
  rooms: Array<SyncedChatRoom>
  summary: {
    requested_rooms: number
    synced_rooms: number
  }
  sync_policy: ChatRoomSyncPolicy
}

type ChatRoomSyncPolicy = {
  max_messages_per_room: number
  max_models_per_room: number
  stores_api_keys: false
  stores_authorization_headers: false
  stores_messages: true
}

const syncPolicy: ChatRoomSyncPolicy = {
  max_messages_per_room: maxMessagesPerRoom,
  max_models_per_room: maxModelsPerRoom,
  stores_api_keys: false,
  stores_authorization_headers: false,
  stores_messages: true,
}

type ChatRoomScopeInput = { workspaceId?: unknown }

export async function listChatRoomsForRequest(
  input: ChatRoomScopeInput = {},
): Promise<
  ChatRoomsListResponse | Response
> {
  const session = await readCurrentSession()

  if (!session) {
    return apiErrorResponse(API_ERROR_CODES.unauthorized, 'Unauthorized', 401)
  }

  const scope = await resolveChatRoomScope(session.user.id, input.workspaceId)
  if (scope instanceof Response) return scope

  const rows = await db
    .select()
    .from(chatRoom)
    .where(
      and(
        chatRoomScopeFilter(session.user.id, scope.workspaceId),
        isNull(chatRoom.deletedAt),
      ),
    )
    .orderBy(desc(chatRoom.updatedAt))
    .limit(maxRoomsPerSync)

  return {
    object: 'chat_room_list',
    rooms: rows
      .filter((row) => row.deletedAt === null)
      .map(mapRowToSyncedRoom),
    sync_policy: syncPolicy,
  }
}

export async function syncChatRoomsForRequest(
  body: Record<string, unknown>,
  input: ChatRoomScopeInput = {},
): Promise<ChatRoomsSyncResponse | Response> {
  const session = await readCurrentSession()

  if (!session) {
    return apiErrorResponse(API_ERROR_CODES.unauthorized, 'Unauthorized', 401)
  }

  const scope = await resolveChatRoomScope(session.user.id, input.workspaceId)
  if (scope instanceof Response) return scope

  const rawRooms = Array.isArray(body.rooms)
    ? body.rooms
    : body.room && typeof body.room === 'object'
      ? [body.room]
      : null

  if (!rawRooms) {
    return apiErrorResponse(
      API_ERROR_CODES.invalidRequest,
      'Chat room sync requires a rooms array or room object.',
      400,
    )
  }

  if (rawRooms.length > maxRoomsPerSync) {
    return apiErrorResponse(
      API_ERROR_CODES.invalidRequest,
      `Chat room sync accepts at most ${maxRoomsPerSync} rooms per request.`,
      400,
    )
  }

  const parsedRoomCandidates = rawRooms.map(parseChatRoomInput)

  if (
    parsedRoomCandidates.length === 0 ||
    parsedRoomCandidates.some((room) => room === null)
  ) {
    return apiErrorResponse(
      API_ERROR_CODES.invalidRequest,
      'Chat room sync requires every submitted room to be valid.',
      400,
    )
  }
  const parsedRooms = parsedRoomCandidates.filter(
    (room): room is SyncedChatRoom => room !== null,
  )

  const syncedRooms: Array<SyncedChatRoom> = []

  for (const room of parsedRooms) {
    const values = {
      deletedAt: null,
      messagesJson: JSON.stringify(room.messages),
      modelIds: JSON.stringify(room.modelInstances ? { version: 1, modelIds: room.modelIds, modelInstances: room.modelInstances } : room.modelIds),
      title: room.title,
      updatedAt: new Date(room.updatedAt),
    }

    // Atomic upsert. The previous select-then-insert was non-atomic: two
    // concurrent syncs of the same brand-new room both saw "not existing" and
    // both inserted, and the loser hit a duplicate-key violation on
    // chat_room_pkey that failed the ENTIRE sync with a 503. onConflictDoUpdate
    // is race-free; `setWhere` keeps the update owner-scoped so a guessed room
    // id can never clobber another user's room (PG simply no-ops that row).
    const [written] = await db
      .insert(chatRoom)
      .values({
        ...values,
        id: room.id,
        userId: session.user.id,
        workspaceId: scope.workspaceId,
      })
      .onConflictDoUpdate({
        target: chatRoom.id,
        set: values,
        setWhere: and(
          eq(chatRoom.userId, session.user.id),
          scope.workspaceId === null
            ? isNull(chatRoom.workspaceId)
            : eq(chatRoom.workspaceId, scope.workspaceId),
          isNull(chatRoom.deletedAt),
          lt(chatRoom.updatedAt, values.updatedAt),
        ),
      })
      .returning({ id: chatRoom.id })

    if (written) {
      syncedRooms.push({
        ...room,
        updatedAt: values.updatedAt.toISOString(),
      })
    }
  }

  return {
    object: 'chat_room_sync_receipt',
    rooms: syncedRooms,
    summary: {
      requested_rooms: rawRooms.length,
      synced_rooms: syncedRooms.length,
    },
    sync_policy: syncPolicy,
  }
}

export async function deleteChatRoomForRequest(
  body: Record<string, unknown>,
  input: ChatRoomScopeInput = {},
): Promise<
  | Response
  | { deleted: boolean; id: string; object: 'chat_room_delete_receipt' }
  | { deleted_count: number; object: 'chat_room_delete_all_receipt' }
> {
  const session = await readCurrentSession()

  if (!session) {
    return apiErrorResponse(API_ERROR_CODES.unauthorized, 'Unauthorized', 401)
  }

  const scope = await resolveChatRoomScope(session.user.id, input.workspaceId)
  if (scope instanceof Response) return scope

  const keys = Object.keys(body)
  const deletesOne = keys.length === 1 && keys[0] === 'id'
  const deletesAll = keys.length === 1 && keys[0] === 'all' && body.all === true
  const id = deletesOne ? readString(body.id, 160) : null

  if ((!deletesOne || !id) && !deletesAll) {
    return apiErrorResponse(
      API_ERROR_CODES.invalidRequest,
      'Chat room delete requires exactly one of { id: string } or { all: true }.',
      400,
    )
  }

  const deletedAt = new Date()

  if (deletesAll) {
    const written = await db
      .update(chatRoom)
      .set({
        deletedAt,
        messagesJson: '[]',
        modelIds: '[]',
        title: '',
        updatedAt: deletedAt,
      })
      .where(
        and(
          chatRoomScopeFilter(session.user.id, scope.workspaceId),
          isNull(chatRoom.deletedAt),
        ),
      )
      .returning({ id: chatRoom.id })

    return {
      deleted_count: written.length,
      object: 'chat_room_delete_all_receipt',
    }
  }

  // Keep a tombstone so an older snapshot from another tab (or an HTTP POST
  // that continued after client-side abort) cannot recreate the room.
  // Tombstoned ids never revive; creating a room always uses a new id.
  const [written] = await db
    .insert(chatRoom)
    .values({
      deletedAt,
      id: id!,
      messagesJson: '[]',
      modelIds: '[]',
      title: '',
      updatedAt: deletedAt,
      userId: session.user.id,
      workspaceId: scope.workspaceId,
    })
    .onConflictDoUpdate({
      target: chatRoom.id,
      set: {
        deletedAt,
        messagesJson: '[]',
        modelIds: '[]',
        title: '',
        updatedAt: deletedAt,
      },
      setWhere: chatRoomScopeFilter(session.user.id, scope.workspaceId),
    })
    .returning({ id: chatRoom.id })

  return {
    deleted: Boolean(written),
    id: id!,
    object: 'chat_room_delete_receipt',
  }
}

async function resolveChatRoomScope(userId: string, rawWorkspaceId: unknown) {
  if (rawWorkspaceId === undefined) {
    return { workspaceId: null }
  }

  const workspaceId = readString(rawWorkspaceId, 160)
  if (!workspaceId) {
    return apiErrorResponse(
      API_ERROR_CODES.invalidRequest,
      'A valid workspace_id is required when selecting a workspace.',
      400,
    )
  }

  const access = await resolveWorkspaceRoleForUser(userId, workspaceId)
  if (!access) {
    // Do not reveal whether the workspace exists or which membership failed.
    return apiErrorResponse(
      API_ERROR_CODES.invalidRequest,
      'Workspace is unavailable.',
      404,
    )
  }

  return { workspaceId: access.workspaceId }
}

function chatRoomScopeFilter(userId: string, workspaceId: string | null) {
  return and(
    eq(chatRoom.userId, userId),
    workspaceId === null
      ? isNull(chatRoom.workspaceId)
      : eq(chatRoom.workspaceId, workspaceId),
  )
}

function parseChatRoomInput(value: unknown): SyncedChatRoom | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  const record = value as ChatRoomInput
  const id = readString(record.id, 160)
  const title = readString(record.title, 120) ?? 'New chat'
  const modelIds = readStringArray(record.modelIds, maxModelsPerRoom)
  const explicitlyEmptyModels =
    Array.isArray(record.modelIds) && record.modelIds.length === 0
  const modelInstances = parseModelInstances(record.modelInstances, modelIds)
  const messages = parseMessages(record.messages)
  const updatedAt = readRoomUpdatedAt(record.updatedAt)

  if (!id || modelInstances === null || (modelIds.length === 0 && !explicitlyEmptyModels) || !updatedAt) {
    return null
  }

  return {
    id,
    messages,
    modelIds,
    ...(modelInstances ? { modelInstances } : {}),
    title,
    updatedAt,
  }
}

function parseMessages(value: unknown): Array<ChatRoomMessage> {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .slice(-maxMessagesPerRoom)
    .map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return null
      }

      const record = item as Record<string, unknown>
      const content = readString(record.content, maxContentLength)
      const toolCalls = normalizeChatToolCalls(
        record.toolCalls ?? record.tool_calls,
      )
      const id = readString(record.id, 160)
      const role =
        record.role === 'assistant' ||
        record.role === 'system' ||
        record.role === 'user'
          ? record.role
          : null

      if ((!content && toolCalls.length === 0) || !id || !role) {
        return null
      }

      const modelId = readString(record.modelId, 160) ?? undefined
      const status =
        record.status === 'error' ||
        record.status === 'pending' ||
        record.status === 'sent'
          ? record.status
          : undefined

      const message: ChatRoomMessage = {
        ...readChatMessageMetadata(record),
        content: content ?? '',
        createdAt: readLenientDateString(record.createdAt),
        id,
        modelId,
        modelInstanceId: readString(record.modelInstanceId, 160) ?? undefined,
        role,
        status,
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      }

      return message
    })
    .filter((item): item is ChatRoomMessage => item !== null)
}

function mapRowToSyncedRoom(row: typeof chatRoom.$inferSelect): SyncedChatRoom {
  return {
    id: row.id,
    messages: parseStoredMessages(row.messagesJson),
    ...readStoredModelSelection(row.modelIds),
    title: row.title,
    updatedAt: row.updatedAt.toISOString(),
  }
}

function parseStoredMessages(value: string): Array<ChatRoomMessage> {
  try {
    return parseMessages(JSON.parse(value))
  } catch {
    return []
  }
}

function readStoredModelSelection(value: string): { modelIds: string[]; modelInstances?: ChatModelInstance[] } {
  try {
    const stored = JSON.parse(value)
    if (Array.isArray(stored)) return { modelIds: readStringArray(stored, maxModelsPerRoom) }
    if (stored?.version === 1) {
      const modelIds = readStringArray(stored.modelIds, maxModelsPerRoom)
      const modelInstances = parseModelInstances(stored.modelInstances, modelIds)
      if (modelInstances) return { modelIds, modelInstances }
    }
  } catch { /* Corrupt stored selections stay unselected. */ }
  return { modelIds: [] }
}

function readString(value: unknown, maxLength: number) {
  return typeof value === 'string' && value.trim()
    ? value.trim().slice(0, maxLength)
    : null
}

function readStringArray(value: unknown, maxItems: number) {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((item) => readString(item, 160))
    .filter((item): item is string => item !== null)
    .slice(0, maxItems)
}

function readRoomUpdatedAt(value: unknown) {
  if (typeof value === 'string') {
    const date = new Date(value)
    if (!Number.isNaN(date.getTime())) {
      return new Date(Math.min(date.getTime(), Date.now())).toISOString()
    }
  }

  return null
}

function readLenientDateString(value: unknown) {
  const parsed = readRoomUpdatedAt(value)
  if (parsed) return parsed
  return new Date().toISOString()
}
