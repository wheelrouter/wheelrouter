export const PROVIDER_CHANNEL_RECOVERY_BASE_DELAY_MS = 30_000
export const PROVIDER_CHANNEL_RECOVERY_MAX_DELAY_MS = 15 * 60_000
export const PROVIDER_CHANNEL_RECOVERY_FAILURE_THRESHOLD = 3

export type ProviderChannelRecoveryState = {
  failureCount: number
  lastFailureAt: Date
  status: 'enabled' | 'degraded' | 'disabled'
}

/** Returns null when no automatic probe is allowed or the state is malformed. */
export function getProviderChannelNextRecoveryProbeAt(
  state: ProviderChannelRecoveryState,
): Date | null {
  if (state.status !== 'degraded') return null
  if (
    !Number.isSafeInteger(state.failureCount) ||
    state.failureCount < PROVIDER_CHANNEL_RECOVERY_FAILURE_THRESHOLD
  ) {
    return null
  }

  if (!(state.lastFailureAt instanceof Date)) return null
  const lastFailureAtMs = state.lastFailureAt.getTime()
  if (!Number.isSafeInteger(lastFailureAtMs) || lastFailureAtMs < 0) return null

  const exponent = Math.min(
    state.failureCount - PROVIDER_CHANNEL_RECOVERY_FAILURE_THRESHOLD,
    5,
  )
  const delayMs = Math.min(
    PROVIDER_CHANNEL_RECOVERY_BASE_DELAY_MS * 2 ** exponent,
    PROVIDER_CHANNEL_RECOVERY_MAX_DELAY_MS,
  )
  const nextProbeAtMs = lastFailureAtMs + delayMs
  if (!Number.isSafeInteger(nextProbeAtMs)) return null

  const nextProbeAt = new Date(nextProbeAtMs)
  return Number.isNaN(nextProbeAt.getTime()) ? null : nextProbeAt
}

/** Fail-closed: malformed state or time values are never considered due. */
export function isProviderChannelRecoveryProbeDue(
  state: ProviderChannelRecoveryState,
  now: Date,
): boolean {
  if (!(now instanceof Date)) return false
  const nowMs = now.getTime()
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) return false

  const nextProbeAt = getProviderChannelNextRecoveryProbeAt(state)
  return nextProbeAt !== null && nowMs >= nextProbeAt.getTime()
}
