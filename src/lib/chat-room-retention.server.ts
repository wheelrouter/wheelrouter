import { and, eq, isNotNull, isNull, lt } from 'drizzle-orm'

import { db } from '#/db'
import { chatRoom } from '#/db/schema'

const millisecondsPerDay = 86_400_000
const maximumDateRangeDays = 100_000_000

export const chatRoomRetentionEnvironment = {
  activeDays: 'CHAT_ROOM_RETENTION_DAYS',
  tombstoneDays: 'CHAT_ROOM_TOMBSTONE_RETENTION_DAYS',
} as const

export type ChatRoomRetentionConfig =
  | {
      enabled: false
      reason: 'invalid' | 'not_configured'
    }
  | {
      activeDays: number
      enabled: true
      tombstoneDays: number | null
    }

export type ChatRoomRetentionScope = {
  userId: string
  workspaceId: string | null
}

type RetentionMutationInput = {
  cutoff: Date
  scope: ChatRoomRetentionScope
}

type RetentionScrubInput = RetentionMutationInput & {
  scrubbedAt: Date
}

export type ChatRoomRetentionStore = {
  purgeExpiredTombstones(input: RetentionMutationInput): Promise<number>
  scrubExpiredActiveRooms(input: RetentionScrubInput): Promise<number>
}

export type ChatRoomRetentionResult =
  | {
      object: 'chat_room_retention_receipt'
      status: 'disabled'
      reason: 'invalid' | 'not_configured'
    }
  | {
      object: 'chat_room_retention_receipt'
      status: 'completed'
      purged_tombstones: number
      scrubbed_rooms: number
    }

export function createChatRoomRetentionScrubPatch(scrubbedAt: Date) {
  return {
    deletedAt: scrubbedAt,
    messagesJson: '[]',
    modelIds: '[]',
    title: '',
    updatedAt: scrubbedAt,
  } as const
}

export function readChatRoomRetentionConfig(
  environment: Record<string, string | undefined>,
): ChatRoomRetentionConfig {
  const activeValue = environment[chatRoomRetentionEnvironment.activeDays]

  if (typeof activeValue === 'undefined' || activeValue === '') {
    return { enabled: false, reason: 'not_configured' }
  }

  const activeDays = readStrictPositiveDays(activeValue)
  if (activeDays === null) {
    return { enabled: false, reason: 'invalid' }
  }

  const tombstoneValue =
    environment[chatRoomRetentionEnvironment.tombstoneDays]
  if (typeof tombstoneValue === 'undefined' || tombstoneValue === '') {
    return { activeDays, enabled: true, tombstoneDays: null }
  }

  const tombstoneDays = readStrictPositiveDays(tombstoneValue)
  if (tombstoneDays === null) {
    return { enabled: false, reason: 'invalid' }
  }

  return { activeDays, enabled: true, tombstoneDays }
}

export async function runChatRoomRetention(input: {
  environment?: Record<string, string | undefined>
  now?: Date
  scope: ChatRoomRetentionScope
  store?: ChatRoomRetentionStore
}): Promise<ChatRoomRetentionResult> {
  const scope = readScope(input.scope)
  const config = readChatRoomRetentionConfig(
    input.environment ?? process.env,
  )

  if (!config.enabled) {
    return {
      object: 'chat_room_retention_receipt',
      reason: config.reason,
      status: 'disabled',
    }
  }

  const now = input.now ? new Date(input.now) : new Date()
  if (Number.isNaN(now.getTime())) {
    throw new Error('Chat room retention requires a valid clock value.')
  }

  const store = input.store ?? drizzleChatRoomRetentionStore
  const scrubbedRooms = await store.scrubExpiredActiveRooms({
    cutoff: daysBefore(now, config.activeDays),
    scope,
    scrubbedAt: now,
  })
  const purgedTombstones = config.tombstoneDays
    ? await store.purgeExpiredTombstones({
        cutoff: daysBefore(now, config.tombstoneDays),
        scope,
      })
    : 0

  return {
    object: 'chat_room_retention_receipt',
    purged_tombstones: purgedTombstones,
    scrubbed_rooms: scrubbedRooms,
    status: 'completed',
  }
}

export const drizzleChatRoomRetentionStore: ChatRoomRetentionStore = {
  async scrubExpiredActiveRooms({ cutoff, scope, scrubbedAt }) {
    const rows = await db
      .update(chatRoom)
      .set(createChatRoomRetentionScrubPatch(scrubbedAt))
      .where(
        and(
          scopeFilter(scope),
          isNull(chatRoom.deletedAt),
          lt(chatRoom.updatedAt, cutoff),
        ),
      )
      .returning({ id: chatRoom.id })

    return rows.length
  },

  async purgeExpiredTombstones({ cutoff, scope }) {
    const rows = await db
      .delete(chatRoom)
      .where(
        and(
          scopeFilter(scope),
          isNotNull(chatRoom.deletedAt),
          lt(chatRoom.deletedAt, cutoff),
          eq(chatRoom.title, ''),
          eq(chatRoom.modelIds, '[]'),
          eq(chatRoom.messagesJson, '[]'),
        ),
      )
      .returning({ id: chatRoom.id })

    return rows.length
  },
}

function readStrictPositiveDays(value: string) {
  if (!/^[1-9]\d*$/.test(value)) return null

  const days = Number(value)
  return Number.isSafeInteger(days) && days <= maximumDateRangeDays
    ? days
    : null
}

function readScope(scope: ChatRoomRetentionScope): ChatRoomRetentionScope {
  const userId = scope?.userId?.trim()
  const workspaceId = scope?.workspaceId

  if (!userId) {
    throw new Error('Chat room retention requires an explicit user scope.')
  }
  if (workspaceId !== null && !workspaceId?.trim()) {
    throw new Error(
      'Chat room retention requires an explicit workspace scope or null.',
    )
  }

  return {
    userId,
    workspaceId: workspaceId === null ? null : workspaceId.trim(),
  }
}

function scopeFilter(scope: ChatRoomRetentionScope) {
  return and(
    eq(chatRoom.userId, scope.userId),
    scope.workspaceId === null
      ? isNull(chatRoom.workspaceId)
      : eq(chatRoom.workspaceId, scope.workspaceId),
  )
}

function daysBefore(now: Date, days: number) {
  return new Date(now.getTime() - days * millisecondsPerDay)
}
