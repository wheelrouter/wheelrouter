import { readChatRoomRetentionConfig } from './chat-room-retention.server'

export type ChatRoomRetentionSchedulerConfig =
  | { enabled: false }
  | {
      batchLimit: number
      enabled: true
      secret: string
    }

const DEFAULT_BATCH_LIMIT = 50
const MAX_BATCH_LIMIT = 100
const PLACEHOLDER_SECRET =
  /(change-?me|example|placeholder|replace-(?:me|with))/i

/**
 * The scheduler is an independently enabled internal capability. Enabling it
 * without a valid retention policy fails closed before authentication or work.
 */
export function readChatRoomRetentionSchedulerConfig(
  environment: NodeJS.ProcessEnv = process.env,
): ChatRoomRetentionSchedulerConfig {
  const enabled = readBoolean(environment.CHAT_ROOM_RETENTION_SCHEDULER_ENABLED)
  if (!enabled) return { enabled: false }

  const retention = readChatRoomRetentionConfig(environment)
  if (!retention.enabled) {
    throw new Error(
      'CHAT_ROOM_RETENTION_SCHEDULER_ENABLED requires a valid chat room retention policy',
    )
  }

  const secret = environment.CHAT_ROOM_RETENTION_SCHEDULER_SECRET?.trim() ?? ''
  if (secret.length < 32 || PLACEHOLDER_SECRET.test(secret)) {
    throw new Error(
      'CHAT_ROOM_RETENTION_SCHEDULER_SECRET must be a non-placeholder secret of at least 32 characters',
    )
  }

  return {
    batchLimit: readBatchLimit(
      environment.CHAT_ROOM_RETENTION_SCHEDULER_BATCH_LIMIT,
    ),
    enabled: true,
    secret,
  }
}

function readBoolean(value: string | undefined) {
  const normalized = value?.trim().toLowerCase()
  if (normalized === undefined || normalized === '' || normalized === 'false') {
    return false
  }
  if (normalized === 'true') return true
  throw new Error('CHAT_ROOM_RETENTION_SCHEDULER_ENABLED must be true or false')
}

function readBatchLimit(value: string | undefined) {
  if (value === undefined || value.trim() === '') return DEFAULT_BATCH_LIMIT
  const normalized = value.trim()
  if (!/^\d+$/.test(normalized)) {
    throw new Error('CHAT_ROOM_RETENTION_SCHEDULER_BATCH_LIMIT must be an integer')
  }
  const parsed = Number(normalized)
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_BATCH_LIMIT) {
    throw new Error(
      `CHAT_ROOM_RETENTION_SCHEDULER_BATCH_LIMIT must be between 1 and ${MAX_BATCH_LIMIT}`,
    )
  }
  return parsed
}
