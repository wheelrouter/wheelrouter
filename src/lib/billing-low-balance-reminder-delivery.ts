import {
  decideLowBalanceReminder,
  type LowBalanceReminderInput,
  type LowBalanceReminderMetadata,
  type LowBalanceReminderSkipReason,
} from '#/lib/billing-low-balance-reminder'

export type LowBalanceReminderTransport = Readonly<{
  deliver(reminder: LowBalanceReminderMetadata): Promise<void>
}>

export type LowBalanceReminderDeliveryResult =
  | Readonly<{ status: 'delivered' }>
  | Readonly<{ reason: LowBalanceReminderSkipReason; status: 'skipped' }>
  | Readonly<{ reason: 'delivery_failed'; status: 'failed' }>

/**
 * Applies the pure reminder policy before crossing an injected delivery
 * boundary. Provider responses and failures are deliberately collapsed to a
 * fixed result so raw transport details cannot enter billing responses.
 */
export async function deliverLowBalanceReminder(
  input: LowBalanceReminderInput,
  transport: LowBalanceReminderTransport,
): Promise<LowBalanceReminderDeliveryResult> {
  const decision = decideLowBalanceReminder(input)

  if (decision.action === 'skip') {
    return Object.freeze({ reason: decision.reason, status: 'skipped' as const })
  }

  try {
    await transport.deliver(decision.reminder)
    return Object.freeze({ status: 'delivered' as const })
  } catch {
    return Object.freeze({
      reason: 'delivery_failed' as const,
      status: 'failed' as const,
    })
  }
}
