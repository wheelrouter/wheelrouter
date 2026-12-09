import {
  readChatRoomRetentionConfig,
  runChatRoomRetention,
  type ChatRoomRetentionResult,
} from './chat-room-retention.server'
import { listDueChatRoomRetentionScopes } from './chat-room-retention-scopes.server'

const millisecondsPerDay = 86_400_000

export type ChatRoomRetentionSchedulerSummary = {
  completed_scopes: number
  disabled_scopes: number
  object: 'chat_room_retention_scheduler_receipt'
  purged_tombstones: number
  scrubbed_rooms: number
  total_scopes: number
}

export type ChatRoomRetentionSchedulerPreview = {
  batch_full: boolean
  batch_limit: number
  due_scopes: number
  object: 'chat_room_retention_scheduler_preview'
}

export type ChatRoomRetentionSchedulerRuntimeDependencies = {
  environment?: NodeJS.ProcessEnv
  listDueScopes?: typeof listDueChatRoomRetentionScopes
  now?: Date
  runRetention?: typeof runChatRoomRetention
}

type ChatRoomRetentionSchedulerPreviewDependencies = Pick<
  ChatRoomRetentionSchedulerRuntimeDependencies,
  'environment' | 'listDueScopes' | 'now'
>

type PreparedChatRoomRetentionSchedule = {
  environment: NodeJS.ProcessEnv
  now: Date
  scopes: Awaited<ReturnType<typeof listDueChatRoomRetentionScopes>>
}

/** Enumerates one bounded pass without scrubbing or purging any room data. */
export async function previewScheduledChatRoomRetention(
  input: { batchLimit: number },
  dependencies: ChatRoomRetentionSchedulerPreviewDependencies = {},
): Promise<ChatRoomRetentionSchedulerPreview> {
  const { scopes } = await prepareScheduledChatRoomRetention(input, dependencies)

  return {
    batch_full: scopes.length === input.batchLimit,
    batch_limit: input.batchLimit,
    due_scopes: scopes.length,
    object: 'chat_room_retention_scheduler_preview',
  }
}

/** Runs one bounded pass and returns counts only, never tenant scope data. */
export async function runScheduledChatRoomRetention(
  input: { batchLimit: number },
  dependencies: ChatRoomRetentionSchedulerRuntimeDependencies = {},
): Promise<ChatRoomRetentionSchedulerSummary> {
  const { environment, now, scopes } = await prepareScheduledChatRoomRetention(
    input,
    dependencies,
  )

  const runRetention = dependencies.runRetention ?? runChatRoomRetention
  const summary: ChatRoomRetentionSchedulerSummary = {
    completed_scopes: 0,
    disabled_scopes: 0,
    object: 'chat_room_retention_scheduler_receipt',
    purged_tombstones: 0,
    scrubbed_rooms: 0,
    total_scopes: 0,
  }

  for (const scope of scopes) {
    const result = await runRetention({
      environment,
      now,
      scope,
    })
    addResult(summary, result)
  }
  return summary
}

async function prepareScheduledChatRoomRetention(
  input: { batchLimit: number },
  dependencies: ChatRoomRetentionSchedulerPreviewDependencies,
): Promise<PreparedChatRoomRetentionSchedule> {
  if (
    !Number.isSafeInteger(input.batchLimit) ||
    input.batchLimit < 1 ||
    input.batchLimit > 100
  ) {
    throw new Error('Chat room retention scheduler batch limit must be from 1 to 100.')
  }
  const environment = dependencies.environment ?? process.env
  const retentionConfig = readChatRoomRetentionConfig(environment)
  if (!retentionConfig.enabled) {
    throw new Error('Chat room retention policy is unavailable.')
  }
  const now = dependencies.now ? new Date(dependencies.now) : new Date()
  if (Number.isNaN(now.getTime())) {
    throw new Error('Chat room retention scheduler requires a valid clock value.')
  }

  const listDueScopes = dependencies.listDueScopes ??
    listDueChatRoomRetentionScopes
  const scopes = await listDueScopes({
    activeCutoff: daysBefore(now, retentionConfig.activeDays),
    limit: input.batchLimit,
    tombstoneCutoff: retentionConfig.tombstoneDays === null
      ? undefined
      : daysBefore(now, retentionConfig.tombstoneDays),
  })
  if (scopes.length > input.batchLimit) {
    throw new Error('Chat room retention scope enumeration exceeded its limit.')
  }
  return { environment, now, scopes }
}

function addResult(
  summary: ChatRoomRetentionSchedulerSummary,
  result: ChatRoomRetentionResult,
) {
  summary.total_scopes += 1
  if (result.status === 'disabled') {
    summary.disabled_scopes += 1
    return
  }
  summary.completed_scopes += 1
  summary.purged_tombstones += result.purged_tombstones
  summary.scrubbed_rooms += result.scrubbed_rooms
}

function daysBefore(now: Date, days: number) {
  return new Date(now.getTime() - days * millisecondsPerDay)
}
