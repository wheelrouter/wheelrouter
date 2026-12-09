import { createHash, timingSafeEqual } from 'node:crypto'

import { readProviderChannelRecoveryConfig } from './provider-channel-recovery-config'
import { withManagedRecoveryLock } from './managed-recovery-lock.server'
import { runScheduledProviderChannelRecovery } from './provider-channel-recovery-runtime.server'

const headers = { 'cache-control': 'private, no-store' }
const outcomes = [
  'failed',
  'skipped_cooling',
  'skipped_disabled',
  'skipped_duplicate',
  'skipped_enabled',
  'skipped_invalid',
  'skipped_missing_secret',
  'succeeded',
] as const

type RecoveryOutcome = (typeof outcomes)[number]
type RecoveryResult = { outcome: RecoveryOutcome }
type RecoveryLockResult<T> =
  | { acquired: false }
  | { acquired: true; value: T }

export type ProviderChannelRecoveryApiDependencies = {
  run(input: {
    batchLimit: number
    concurrency: number
    timeoutMs: number
  }): Promise<readonly RecoveryResult[]>
  withLock<T>(work: () => Promise<T>): Promise<RecoveryLockResult<T>>
}

/** Authenticated scheduler boundary. All effects and locking are injected. */
export async function handleProviderChannelRecoveryRequest(
  request: Request,
  dependencies: Partial<ProviderChannelRecoveryApiDependencies> = {},
): Promise<Response> {
  if (request.method !== 'POST') {
    return errorResponse('method_not_allowed', 405)
  }

  let config
  try {
    config = readProviderChannelRecoveryConfig()
  } catch {
    return errorResponse('provider_channel_recovery_unavailable', 503)
  }
  if (!config.enabled) return errorResponse('not_found', 404)
  if (!isAuthorized(request.headers.get('authorization'), config.secret)) {
    return errorResponse('unauthorized', 401)
  }

  try {
    const run = dependencies.run ?? runScheduledProviderChannelRecovery
    const withLock = dependencies.withLock ?? withManagedRecoveryLock
    const locked = await withLock(() => run({
      batchLimit: config.batchLimit,
      concurrency: config.concurrency,
      timeoutMs: config.timeoutMs,
    }))
    if (!locked.acquired) {
      return errorResponse('provider_channel_recovery_already_running', 409)
    }
    const summary = summarize(locked.value)
    return Response.json(summary, {
      status: summary.incomplete ? 202 : 200,
      headers,
    })
  } catch {
    return errorResponse('provider_channel_recovery_failed', 503)
  }
}

function errorResponse(error: string, status: number): Response {
  return Response.json({ error }, { status, headers })
}

function isAuthorized(header: string | null, expected: string): boolean {
  const presented = header?.startsWith('Bearer ') ? header.slice(7) : ''
  const presentedDigest = createHash('sha256').update(presented).digest()
  const expectedDigest = createHash('sha256').update(expected).digest()
  return presented.length > 0 && timingSafeEqual(presentedDigest, expectedDigest)
}

function summarize(results: readonly RecoveryResult[]) {
  const counts: Record<RecoveryOutcome, number> = Object.fromEntries(
    outcomes.map(outcome => [outcome, 0]),
  ) as Record<RecoveryOutcome, number>
  for (const result of results.slice(0, 64)) {
    if (!isRecoveryOutcome(result?.outcome)) {
      throw new Error('Invalid provider channel recovery outcome')
    }
    counts[result.outcome] += 1
  }
  return {
    incomplete: counts.failed > 0 || counts.skipped_invalid > 0 ||
      counts.skipped_missing_secret > 0,
    total: Object.values(counts).reduce((sum, count) => sum + count, 0),
    counts,
  }
}

function isRecoveryOutcome(value: unknown): value is RecoveryOutcome {
  return typeof value === 'string' && outcomes.some(outcome => outcome === value)
}
