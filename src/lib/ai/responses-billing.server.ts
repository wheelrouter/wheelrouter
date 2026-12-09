import type { GatewayModel } from '#/lib/ai/models'
import {
  captureUsageBillingTerms,
  type UsageBillingTerms,
} from '#/lib/inference-billing/usage-billing-terms'
import {
  markInferenceBillingPendingReconciliation,
} from '#/lib/inference-billing/non-streaming-persistence.server'
import {
  releasePlatformBillingReservation,
} from '#/lib/inference-billing/platform-credit-reservation.server'

export type ResponsesBillingAttempt = {
  dispatchState: 'prepared' | 'dispatched' | 'unknown'
  terms: UsageBillingTerms
}

export function createResponsesBillingTerms(input: {
  apiKeyId: string
  authorizedPlatformChargeMicroUsd: number
  gatewayRequestId: string
  generationId: string
  model: GatewayModel
  userId: string
  workspaceId: string | null
}) {
  return captureUsageBillingTerms({
    authorizedPlatformChargeMicroUsd: input.authorizedPlatformChargeMicroUsd,
    fundingSource: { kind: 'platform', provider: input.model.provider },
    identity: {
      apiKeyId: input.apiKeyId,
      gatewayRequestId: input.gatewayRequestId,
      generationId: input.generationId,
      surface: 'responses',
      userId: input.userId,
      workspaceId: input.workspaceId,
    },
    price: {
      id: ['runtime', input.model.provider, input.model.id,
        input.model.pricing.inputPerMillionUsd,
        input.model.pricing.outputPerMillionUsd].join(':'),
      modelId: input.model.id,
      platformChargePricing: { ...input.model.pricing },
      provider: input.model.provider,
      upstreamPricing: { ...input.model.pricing },
    },
  })
}

/** Only definitely undispatched work may release funds. */
export async function closeResponsesBillingAttempts(
  attempts: Map<number, ResponsesBillingAttempt>,
) {
  await Promise.all([...attempts].map(([attemptIndex, attempt]) =>
    attempt.dispatchState === 'prepared'
      ? releasePlatformBillingReservation({ attemptIndex, terms: attempt.terms })
      : markInferenceBillingPendingReconciliation({
          requestId: attempt.terms.identity.gatewayRequestId,
        }),
  ))
}
