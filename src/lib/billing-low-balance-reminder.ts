export const LOW_BALANCE_REMINDER_COOLDOWN_MS = 24 * 60 * 60 * 1000

export const LOW_BALANCE_RECOVERY_HREF = '/billing#top-up-credits'

export const LOW_BALANCE_REMINDER_INPUT_ERROR =
  'Invalid low-balance reminder input.'

export type LowBalanceReminderSkipReason =
  | 'preference_disabled'
  | 'balance_above_threshold'
  | 'cooldown_active'

export type LowBalanceReminderMetadata = Readonly<{
  balanceBand: 'zero' | 'below_threshold' | 'at_threshold'
  deficitMicroUsd: number
  kind: 'low_balance'
  recoveryHref: typeof LOW_BALANCE_RECOVERY_HREF
  severity: 'warning'
}>

export type LowBalanceReminderDecision =
  | Readonly<{
      action: 'queue'
      reminder: LowBalanceReminderMetadata
    }>
  | Readonly<{
      action: 'skip'
      reason: LowBalanceReminderSkipReason
    }>

export type LowBalanceReminderInput = {
  currentBalanceMicroUsd: number
  lastDeliveredAt?: Date | null
  lowBalanceAlerts: boolean
  now: Date
  thresholdMicroUsd: number
}

function invalidInput(): never {
  throw new Error(LOW_BALANCE_REMINDER_INPUT_ERROR)
}

function requireNonnegativeSafeInteger(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    invalidInput()
  }
}

function readDateMilliseconds(value: unknown): number {
  if (!(value instanceof Date)) {
    return invalidInput()
  }

  try {
    const milliseconds = Date.prototype.getTime.call(value)
    if (!Number.isFinite(milliseconds)) {
      return invalidInput()
    }
    return milliseconds
  } catch {
    return invalidInput()
  }
}

function skip(reason: LowBalanceReminderSkipReason): LowBalanceReminderDecision {
  return Object.freeze({ action: 'skip' as const, reason })
}

export function decideLowBalanceReminder(
  input: LowBalanceReminderInput,
): LowBalanceReminderDecision {
  requireNonnegativeSafeInteger(input.currentBalanceMicroUsd)
  requireNonnegativeSafeInteger(input.thresholdMicroUsd)

  if (typeof input.lowBalanceAlerts !== 'boolean') {
    invalidInput()
  }

  const nowMs = readDateMilliseconds(input.now)
  const lastDeliveredMs =
    input.lastDeliveredAt === undefined || input.lastDeliveredAt === null
      ? null
      : readDateMilliseconds(input.lastDeliveredAt)

  if (lastDeliveredMs !== null && lastDeliveredMs > nowMs) {
    invalidInput()
  }

  if (!input.lowBalanceAlerts) {
    return skip('preference_disabled')
  }

  if (input.currentBalanceMicroUsd > input.thresholdMicroUsd) {
    return skip('balance_above_threshold')
  }

  if (
    lastDeliveredMs !== null &&
    nowMs - lastDeliveredMs < LOW_BALANCE_REMINDER_COOLDOWN_MS
  ) {
    return skip('cooldown_active')
  }

  const balanceBand =
    input.currentBalanceMicroUsd === 0
      ? 'zero'
      : input.currentBalanceMicroUsd === input.thresholdMicroUsd
        ? 'at_threshold'
        : 'below_threshold'

  const reminder: LowBalanceReminderMetadata = Object.freeze({
    balanceBand,
    deficitMicroUsd:
      input.thresholdMicroUsd - input.currentBalanceMicroUsd,
    kind: 'low_balance',
    recoveryHref: LOW_BALANCE_RECOVERY_HREF,
    severity: 'warning',
  })

  return Object.freeze({ action: 'queue' as const, reminder })
}
