export const STRIPE_WEBHOOK_EVENT_STATUS = {
  failed: 'failed',
  processed: 'processed',
  processing: 'processing',
} as const

export type StripeWebhookEventStatus =
  (typeof STRIPE_WEBHOOK_EVENT_STATUS)[keyof typeof STRIPE_WEBHOOK_EVENT_STATUS]

export const STRIPE_WEBHOOK_PROCESSING_LEASE_SECONDS = 300
export const STRIPE_WEBHOOK_RETRY_AFTER_SECONDS = 30

export type StripeWebhookClaim =
  | { status: 'claimed'; token: string }
  | { status: 'processed' }
  | { status: 'busy' }

export function canRetryStripeWebhookEvent(
  status: StripeWebhookEventStatus | string | null | undefined,
) {
  // Failed events can retry immediately. Processing events require an expired
  // database lease; this status-only predicate cannot authorize their takeover.
  return status === STRIPE_WEBHOOK_EVENT_STATUS.failed
}

export async function claimStripeWebhookEvent(input: {
  tryClaim: () => Promise<string | null>
  readStatus: () => Promise<string | null | undefined>
}): Promise<StripeWebhookClaim> {
  const token = await input.tryClaim()
  if (token) return { status: 'claimed', token }

  const status = await input.readStatus()
  // A live lease, failed race or missing receipt must be retried. Only durable
  // completion permits acknowledging a duplicate delivery as successful.
  return status === STRIPE_WEBHOOK_EVENT_STATUS.processed
    ? { status: 'processed' }
    : { status: 'busy' }
}
