import { createHash, timingSafeEqual } from 'node:crypto'

import { withChatRoomRetentionLock } from './chat-room-retention-lock.server'
import { readChatRoomRetentionSchedulerConfig } from './chat-room-retention-scheduler-config'
import {
  previewScheduledChatRoomRetention,
  runScheduledChatRoomRetention,
  type ChatRoomRetentionSchedulerPreview,
  type ChatRoomRetentionSchedulerSummary,
} from './chat-room-retention-scheduler-runtime.server'

const responseHeaders = { 'cache-control': 'private, no-store' }

type LockResult<T> =
  | { acquired: false }
  | { acquired: true; value: T }

export type ChatRoomRetentionSchedulerApiDependencies = {
  preview(input: { batchLimit: number }): Promise<ChatRoomRetentionSchedulerPreview>
  run(input: { batchLimit: number }): Promise<ChatRoomRetentionSchedulerSummary>
  withLock<T>(work: () => Promise<T>): Promise<LockResult<T>>
}

/** Authenticated scheduler boundary. Effects and locking remain injectable. */
export async function handleChatRoomRetentionSchedulerRequest(
  request: Request,
  dependencies: Partial<ChatRoomRetentionSchedulerApiDependencies> = {},
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'POST') {
    return errorResponse('method_not_allowed', 405)
  }

  let config
  try {
    config = readChatRoomRetentionSchedulerConfig()
  } catch {
    return errorResponse('chat_room_retention_unavailable', 503)
  }
  if (!config.enabled) return errorResponse('not_found', 404)
  if (!isAuthorized(request.headers.get('authorization'), config.secret)) {
    return errorResponse('unauthorized', 401)
  }

  try {
    if (request.method === 'GET') {
      const preview = dependencies.preview ?? previewScheduledChatRoomRetention
      return Response.json(
        readPublicPreview(await preview({ batchLimit: config.batchLimit })),
        { headers: responseHeaders },
      )
    }

    const run = dependencies.run ?? runScheduledChatRoomRetention
    const withLock = dependencies.withLock ?? withChatRoomRetentionLock
    const locked = await withLock(() => run({ batchLimit: config.batchLimit }))
    if (!locked.acquired) {
      return errorResponse('chat_room_retention_already_running', 409)
    }
    return Response.json(readPublicSummary(locked.value), {
      headers: responseHeaders,
    })
  } catch {
    return errorResponse('chat_room_retention_failed', 503)
  }
}

function readPublicPreview(
  value: ChatRoomRetentionSchedulerPreview,
): ChatRoomRetentionSchedulerPreview {
  if (
    value.object !== 'chat_room_retention_scheduler_preview' ||
    !Number.isSafeInteger(value.due_scopes) ||
    value.due_scopes < 0 ||
    !Number.isSafeInteger(value.batch_limit) ||
    value.batch_limit < 1 ||
    value.batch_limit > 100 ||
    value.due_scopes > value.batch_limit ||
    typeof value.batch_full !== 'boolean' ||
    value.batch_full !== (value.due_scopes === value.batch_limit)
  ) {
    throw new Error('Invalid chat room retention scheduler preview.')
  }
  return {
    batch_full: value.batch_full,
    batch_limit: value.batch_limit,
    due_scopes: value.due_scopes,
    object: value.object,
  }
}

function errorResponse(error: string, status: number) {
  return Response.json({ error }, { headers: responseHeaders, status })
}

function isAuthorized(header: string | null, expected: string) {
  const presented = header?.startsWith('Bearer ') ? header.slice(7) : ''
  if (!presented) return false
  return timingSafeEqual(
    createHash('sha256').update(presented).digest(),
    createHash('sha256').update(expected).digest(),
  )
}

function readPublicSummary(
  value: ChatRoomRetentionSchedulerSummary,
): ChatRoomRetentionSchedulerSummary {
  const counts = [
    value.completed_scopes,
    value.disabled_scopes,
    value.purged_tombstones,
    value.scrubbed_rooms,
    value.total_scopes,
  ]
  if (
    value.object !== 'chat_room_retention_scheduler_receipt' ||
    counts.some(count => !Number.isSafeInteger(count) || count < 0) ||
    value.completed_scopes + value.disabled_scopes !== value.total_scopes
  ) {
    throw new Error('Invalid chat room retention scheduler summary.')
  }
  return {
    completed_scopes: value.completed_scopes,
    disabled_scopes: value.disabled_scopes,
    object: value.object,
    purged_tombstones: value.purged_tombstones,
    scrubbed_rooms: value.scrubbed_rooms,
    total_scopes: value.total_scopes,
  }
}
