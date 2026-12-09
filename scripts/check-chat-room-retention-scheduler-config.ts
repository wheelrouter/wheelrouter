import { readChatRoomRetentionSchedulerConfig } from '../src/lib/chat-room-retention-scheduler-config'
import { readChatRoomRetentionConfig } from '../src/lib/chat-room-retention.server'

type ReadinessResult = {
  object: 'chat_room_retention_scheduler_readiness'
  status: 'disabled' | 'ready' | 'invalid'
  scheduler_enabled: boolean
  policy_configured: boolean
  tombstone_cleanup_configured: boolean
  batch_limit: number | null
  secret_configured: boolean
}

const environment = process.env
let requireEnabled = false

try {
  requireEnabled = readRequireEnabled(process.argv.slice(2))
  const result = checkReadiness(environment)
  writeResult(result)

  if (
    result.status === 'invalid'
    || (result.status === 'disabled' && requireEnabled)
  ) {
    process.exitCode = 1
  }
} catch {
  writeResult(invalidResult(environment))
  process.exitCode = 1
}

function checkReadiness(
  input: NodeJS.ProcessEnv,
): ReadinessResult {
  const retention = readChatRoomRetentionConfig(input)
  if (!retention.enabled && retention.reason === 'invalid') {
    return invalidResult(input)
  }

  try {
    const scheduler = readChatRoomRetentionSchedulerConfig(input)
    if (!scheduler.enabled) {
      return {
        object: 'chat_room_retention_scheduler_readiness',
        status: 'disabled',
        scheduler_enabled: false,
        policy_configured: retention.enabled,
        tombstone_cleanup_configured:
          retention.enabled && retention.tombstoneDays !== null,
        batch_limit: null,
        secret_configured: hasConfiguredSecret(input),
      }
    }

    return {
      object: 'chat_room_retention_scheduler_readiness',
      status: 'ready',
      scheduler_enabled: true,
      policy_configured: true,
      tombstone_cleanup_configured: retention.enabled
        && retention.tombstoneDays !== null,
      batch_limit: scheduler.batchLimit,
      secret_configured: true,
    }
  } catch {
    return invalidResult(input, retention)
  }
}

function invalidResult(
  input: NodeJS.ProcessEnv,
  retention = readSafeRetentionConfig(input),
): ReadinessResult {
  return {
    object: 'chat_room_retention_scheduler_readiness',
    status: 'invalid',
    scheduler_enabled:
      input.CHAT_ROOM_RETENTION_SCHEDULER_ENABLED?.trim().toLowerCase()
      === 'true',
    policy_configured: retention?.enabled === true,
    tombstone_cleanup_configured:
      retention?.enabled === true && retention.tombstoneDays !== null,
    batch_limit: null,
    secret_configured: hasConfiguredSecret(input),
  }
}

function readSafeRetentionConfig(input: NodeJS.ProcessEnv) {
  try {
    return readChatRoomRetentionConfig(input)
  } catch {
    return null
  }
}

function hasConfiguredSecret(input: NodeJS.ProcessEnv) {
  return (input.CHAT_ROOM_RETENTION_SCHEDULER_SECRET?.trim().length ?? 0) > 0
}

function readRequireEnabled(arguments_: Array<string>) {
  if (arguments_.length === 0) return false
  if (arguments_.length === 1 && arguments_[0] === '--require-enabled') {
    return true
  }
  throw new Error('Invalid arguments')
}

function writeResult(result: ReadinessResult) {
  process.stdout.write(`${JSON.stringify(result)}\n`)
}
