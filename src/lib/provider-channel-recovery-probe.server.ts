import { isProviderChannelRecoveryProbeDue } from '#/lib/ai/provider-channel-recovery-policy'
import { isManagedProviderChannelProvider } from '#/lib/ai/provider-channel-provider-policy'
import type { ProviderId } from '#/lib/ai/models'
import type { ProviderChannelSecretReferenceResolution } from '#/lib/provider-channel-secret-reference.server'

const DEFAULT_CONCURRENCY = 3
const MAX_CONCURRENCY = 8
const DEFAULT_TIMEOUT_MS = 5_000
const MAX_TIMEOUT_MS = 30_000

export type ProviderChannelRecoveryProbeCandidate = {
  baseUrl: string | null
  credential: ProviderChannelSecretReferenceResolution
  failureCount: number
  id: string
  lastFailureAt: Date
  provider: string
  status: 'enabled' | 'degraded' | 'disabled'
}

export type ProviderChannelRecoveryProbeHealthResult = {
  channelId: string
  code: 'recovery_probe_failed' | 'recovery_probe_succeeded'
  healthy: boolean
}

export type ProviderChannelRecoveryProbeSummary = {
  channelId: string | null
  outcome:
    | 'failed'
    | 'skipped_cooling'
    | 'skipped_disabled'
    | 'skipped_duplicate'
    | 'skipped_enabled'
    | 'skipped_invalid'
    | 'skipped_missing_secret'
    | 'succeeded'
}

export type ProviderChannelRecoverySourceIdentityInspection =
  | Readonly<{
      baseUrl: string
      channelId: string
      provider: ProviderId
      valid: true
    }>
  | Readonly<{
      channelId: string | null
      valid: false
    }>

export type ProviderChannelRecoveryProbeClock = {
  clearTimeout(handle: unknown): void
  now(): Date
  setTimeout(callback: () => void, delayMs: number): unknown
}

export type RunProviderChannelRecoveryProbesInput = {
  candidates: readonly ProviderChannelRecoveryProbeCandidate[]
  clock: ProviderChannelRecoveryProbeClock
  concurrency?: number
  probe(input: {
    baseUrl: string
    channelId: string
    credential: string
    provider: ProviderId
    signal: AbortSignal
  }): Promise<boolean>
  recordHealth(result: ProviderChannelRecoveryProbeHealthResult): Promise<void>
  timeoutMs?: number
}

/**
 * Coordinates opt-in recovery probes without loading channels, resolving
 * credentials, or performing network/database I/O itself. Callers inject all
 * effects; summaries and health records contain fixed, credential-free data.
 */
export async function runProviderChannelRecoveryProbes(
  input: RunProviderChannelRecoveryProbesInput,
): Promise<ProviderChannelRecoveryProbeSummary[]> {
  const concurrency = readBoundedInteger(
    input.concurrency,
    DEFAULT_CONCURRENCY,
    MAX_CONCURRENCY,
  )
  const timeoutMs = readBoundedInteger(
    input.timeoutMs,
    DEFAULT_TIMEOUT_MS,
    MAX_TIMEOUT_MS,
  )
  const now = input.clock.now()
  const seen = new Set<string>()
  const summaries: ProviderChannelRecoveryProbeSummary[] = []
  const runnable: Array<{
    candidate: ProviderChannelRecoveryProbeCandidate
    index: number
  }> = []

  for (const candidate of input.candidates) {
    const index = summaries.length
    const identity = inspectProviderChannelRecoverySourceIdentity(candidate)
    if (!identity.valid || !isProviderChannelRecoveryProbeClockTimeValid(now)) {
      summaries.push({ channelId: identity.channelId, outcome: 'skipped_invalid' })
      continue
    }
    const { channelId } = identity
    if (seen.has(channelId)) {
      summaries.push({ channelId, outcome: 'skipped_duplicate' })
      continue
    }
    seen.add(channelId)
    if (candidate.status === 'enabled') {
      summaries.push({ channelId, outcome: 'skipped_enabled' })
      continue
    }
    if (candidate.status === 'disabled') {
      summaries.push({ channelId, outcome: 'skipped_disabled' })
      continue
    }
    if (!isProviderChannelRecoveryProbeDue({
      failureCount: candidate.failureCount,
      lastFailureAt: candidate.lastFailureAt,
      status: candidate.status,
    }, now)) {
      summaries.push({ channelId, outcome: 'skipped_cooling' })
      continue
    }
    if (!isSafelyResolvedCredential(candidate.credential)) {
      summaries.push({ channelId, outcome: 'skipped_missing_secret' })
      continue
    }
    summaries.push({ channelId, outcome: 'failed' })
    runnable.push({ candidate, index })
  }

  let cursor = 0
  const workers = Array.from(
    { length: Math.min(concurrency, runnable.length) },
    async () => {
      while (cursor < runnable.length) {
        const current = runnable[cursor++]
        summaries[current.index] = await runOneProbe({
          candidate: current.candidate,
          clock: input.clock,
          probe: input.probe,
          recordHealth: input.recordHealth,
          timeoutMs,
        })
      }
    },
  )
  await Promise.all(workers)
  return summaries
}

/**
 * Validates only the non-secret channel identity needed before a caller loads
 * a credential reference. The coordinator applies state/cooldown policy later.
 */
export function inspectProviderChannelRecoverySourceIdentity(input: Readonly<{
  baseUrl: unknown
  id: unknown
  provider: unknown
}>): ProviderChannelRecoverySourceIdentityInspection {
  const channelId = readChannelId(input.id)
  const provider = readProvider(input.provider)
  const baseUrl = readHttpsBaseUrl(input.baseUrl)
  return channelId && provider && baseUrl
    ? Object.freeze({ baseUrl, channelId, provider, valid: true as const })
    : Object.freeze({ channelId, valid: false as const })
}

export function isProviderChannelRecoveryProbeClockTimeValid(
  value: unknown,
): value is Date {
  return value instanceof Date &&
    Number.isSafeInteger(value.getTime()) && value.getTime() >= 0
}

async function runOneProbe(input: {
  candidate: ProviderChannelRecoveryProbeCandidate
  clock: ProviderChannelRecoveryProbeClock
  probe: RunProviderChannelRecoveryProbesInput['probe']
  recordHealth: RunProviderChannelRecoveryProbesInput['recordHealth']
  timeoutMs: number
}): Promise<ProviderChannelRecoveryProbeSummary> {
  const controller = new AbortController()
  let handle: unknown
  const timeout = new Promise<boolean>((resolve) => {
    handle = input.clock.setTimeout(() => {
      controller.abort()
      resolve(false)
    }, input.timeoutMs)
  })
  const probe = Promise.resolve().then(() => input.probe({
    baseUrl: readHttpsBaseUrl(input.candidate.baseUrl) ?? '',
    channelId: input.candidate.id,
    credential: readResolvedCredential(input.candidate.credential),
    provider: readProvider(input.candidate.provider) ?? 'openai',
    signal: controller.signal,
  })).then((healthy) => healthy === true, () => false)

  const healthy = await Promise.race([probe, timeout])
  input.clock.clearTimeout(handle)
  const result: ProviderChannelRecoveryProbeHealthResult = healthy
    ? {
        channelId: input.candidate.id,
        code: 'recovery_probe_succeeded',
        healthy: true,
      }
    : {
        channelId: input.candidate.id,
        code: 'recovery_probe_failed',
        healthy: false,
      }
  try {
    await input.recordHealth(result)
  } catch {
    // A healthy remote response is not a completed recovery until its health
    // transition is durably recorded. Keep recorder errors redacted, but fail
    // closed so callers cannot report an unpersisted recovery as succeeded.
    return {
      channelId: input.candidate.id,
      outcome: 'failed',
    }
  }
  return {
    channelId: input.candidate.id,
    outcome: healthy ? 'succeeded' : 'failed',
  }
}

function isSafelyResolvedCredential(
  resolution: ProviderChannelSecretReferenceResolution,
): resolution is Extract<ProviderChannelSecretReferenceResolution, { configured: true }> {
  if (!resolution.configured) return false
  const descriptor = Object.getOwnPropertyDescriptor(resolution, 'value')
  return descriptor?.enumerable === false &&
    typeof descriptor.value === 'string' && descriptor.value.length > 0
}

function readResolvedCredential(
  resolution: ProviderChannelSecretReferenceResolution,
): string {
  return isSafelyResolvedCredential(resolution) ? resolution.value : ''
}

function readBoundedInteger(
  value: number | undefined,
  fallback: number,
  maximum: number,
): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
    ? Math.min(value, maximum)
    : fallback
}

function readChannelId(value: unknown): string | null {
  return typeof value === 'string' &&
    value.length > 0 && value.length <= 160 &&
    /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(value)
    ? value
    : null
}

function readProvider(value: unknown): ProviderId | null {
  return typeof value === 'string' && isManagedProviderChannelProvider(value)
    ? value
    : null
}

function readHttpsBaseUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2_048) {
    return null
  }
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password &&
      !url.search && !url.hash
      ? url.toString()
      : null
  } catch {
    return null
  }
}
