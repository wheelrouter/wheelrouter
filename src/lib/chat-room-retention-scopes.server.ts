import { and, asc, eq, isNotNull, isNull, lt, or } from 'drizzle-orm'

import { db } from '#/db'
import { chatRoom } from '#/db/schema'

export type ChatRoomRetentionScope = Readonly<{
  userId: string
  workspaceId: string | null
}>

type ListDueScopesInput = Readonly<{
  activeCutoff: Date
  tombstoneCutoff?: Date
  limit: number
}>

export type ChatRoomRetentionScopeStore = {
  listDueScopes(
    input: ListDueScopesInput,
  ): Promise<ReadonlyArray<ChatRoomRetentionScope>>
}

export async function listDueChatRoomRetentionScopes(input: {
  activeCutoff: Date
  tombstoneCutoff?: Date
  limit: number
  store?: ChatRoomRetentionScopeStore
}): Promise<ReadonlyArray<ChatRoomRetentionScope>> {
  const activeCutoff = readCutoff(input.activeCutoff, 'active')
  const tombstoneCutoff =
    input.tombstoneCutoff === undefined
      ? undefined
      : readCutoff(input.tombstoneCutoff, 'tombstone')
  const limit = readLimit(input.limit)

  const rows = await (input.store ?? drizzleChatRoomRetentionScopeStore).listDueScopes({
    activeCutoff,
    tombstoneCutoff,
    limit,
  })

  const scopes = new Map<string, ChatRoomRetentionScope>()
  for (const row of rows) {
    const scope = readScope(row)
    scopes.set(JSON.stringify([scope.userId, scope.workspaceId]), scope)
  }

  return Object.freeze(
    [...scopes.values()].sort(compareScopes).slice(0, limit),
  )
}

const drizzleChatRoomRetentionScopeStore: ChatRoomRetentionScopeStore = {
  async listDueScopes({ activeCutoff, tombstoneCutoff, limit }) {
    const activeRoomIsDue = and(
      isNull(chatRoom.deletedAt),
      lt(chatRoom.updatedAt, activeCutoff),
    )
    const dueRoomFilter = tombstoneCutoff
      ? or(
          activeRoomIsDue,
          and(
            isNotNull(chatRoom.deletedAt),
            lt(chatRoom.deletedAt, tombstoneCutoff),
            eq(chatRoom.title, ''),
            eq(chatRoom.modelIds, '[]'),
            eq(chatRoom.messagesJson, '[]'),
          ),
        )
      : activeRoomIsDue

    return db
      .selectDistinct({
        userId: chatRoom.userId,
        workspaceId: chatRoom.workspaceId,
      })
      .from(chatRoom)
      .where(dueRoomFilter)
      .orderBy(asc(chatRoom.userId), asc(chatRoom.workspaceId))
      .limit(limit)
  },
}

function readCutoff(value: Date, label: string) {
  const cutoff = new Date(value)
  if (Number.isNaN(cutoff.getTime())) {
    throw new Error(`Chat room retention requires a valid ${label} cutoff.`)
  }
  return cutoff
}

function readLimit(value: number) {
  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw new Error('Chat room retention scope limit must be an integer from 1 to 100.')
  }
  return value
}

function readScope(scope: ChatRoomRetentionScope): ChatRoomRetentionScope {
  const userId = typeof scope?.userId === 'string' ? scope.userId.trim() : ''
  const workspaceId = scope?.workspaceId === null
    ? null
    : typeof scope?.workspaceId === 'string'
      ? scope.workspaceId.trim()
      : ''
  if (
    !userId ||
    workspaceId === ''
  ) {
    throw new Error('Chat room retention scope store returned an invalid scope.')
  }

  return Object.freeze({
    userId,
    workspaceId,
  })
}

function compareScopes(left: ChatRoomRetentionScope, right: ChatRoomRetentionScope) {
  const userOrder = compareText(left.userId, right.userId)
  if (userOrder !== 0) return userOrder
  if (left.workspaceId === right.workspaceId) return 0
  if (left.workspaceId === null) return 1
  if (right.workspaceId === null) return -1
  return compareText(left.workspaceId, right.workspaceId)
}

function compareText(left: string, right: string) {
  return left < right ? -1 : left > right ? 1 : 0
}
