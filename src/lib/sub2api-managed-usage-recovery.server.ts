import { finalizeApiKeyTokenReservation } from './api-key-token-limit.server'
import type { ManagedCoreConfig } from './sub2api-managed-client.server'
import { reconcileManagedUsage } from './sub2api-managed-reconciliation.server'

type ManagedUsageRecoveryDependencies = {
  finalizeReservation?: typeof finalizeApiKeyTokenReservation
  reconcileUsage?: typeof reconcileManagedUsage
  sleep?: (milliseconds: number) => Promise<void>
}

/**
 * Give the native receipt a short chance to arrive, then persist the token
 * hold as pending reconciliation. This function only polls an already
 * dispatched request: it never replays inference or creates another debit.
 *
 * The pending transition also runs when polling throws. A malformed, delayed,
 * or temporarily unavailable receipt must not leave a dispatched reservation
 * looking like a request that has not entered recovery.
 */
export async function completeManagedUsageRecovery(input: {
  config: ManagedCoreConfig
  generationId: string
  requestId: string
}, dependencies: ManagedUsageRecoveryDependencies = {}) {
  const reconcileUsage = dependencies.reconcileUsage ?? reconcileManagedUsage
  const finalizeReservation = dependencies.finalizeReservation ?? finalizeApiKeyTokenReservation
  const sleep = dependencies.sleep ?? (milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)))
  let finalized = false

  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      if (await reconcileUsage(input.generationId, input.config) === 'finalized') {
        finalized = true
        return 'finalized' as const
      }
      if (attempt < 3) await sleep(150 * (attempt + 1))
    }
    return 'pending' as const
  } finally {
    if (!finalized) {
      await finalizeReservation({
        requestId: input.requestId,
        outcome: { dispatched: true, kind: 'unknown' },
      })
    }
  }
}
