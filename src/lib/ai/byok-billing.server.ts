import { calculateByokPlatformFee } from '#/lib/byok-platform-fee'

// Single source of truth for "how much do we actually charge the wallet for this
// generation" across the chat, Responses, and text-completion surfaces. Keeping
// it here prevents the three billing paths from diverging on the BYOK policy:
// BYOK requests owe only the 5% platform fee (and the first 1,000,000 BYOK
// requests each calendar month are free), NOT the full upstream model price.
// Non-BYOK requests are charged the full provider cost, unchanged.

export type ChargedCostInput = {
  isByok: boolean
  // Full provider/model cost in micro-USD before any BYOK or waiver adjustment.
  uncachedCostMicroUsd: number
  // Cache-hit / zero-completion waiver forces the charge to 0 regardless of BYOK.
  waived: boolean
  // Number of BYOK requests already recorded for this billing user in the
  // current calendar month (UTC), i.e. the prior request count that determines
  // where this request falls against the free monthly allowance.
  byokRequestCountMonthToDate: number
}

// Pure computation — no I/O. This is the exact value written to both the usage
// event's costMicroUsd and debited from the wallet, so the ledger stays in sync.
export function computeChargedCostMicroUsd(input: ChargedCostInput): number {
  if (input.waived) {
    return 0
  }

  if (!input.isByok) {
    return input.uncachedCostMicroUsd
  }

  return calculateByokPlatformFee({
    providerCostMicroUsd: input.uncachedCostMicroUsd,
    requestCountMonthToDate: input.byokRequestCountMonthToDate,
  }).feeMicroUsd
}

// Async orchestrator used by the billing surfaces. Only BYOK, non-waived
// requests need the month-to-date count, so the common non-BYOK path avoids the
// extra query entirely.
export async function resolveChargedCostMicroUsd(input: {
  isByok: boolean
  uncachedCostMicroUsd: number
  waived: boolean
  userId: string
}): Promise<number> {
  if (input.waived) {
    return 0
  }

  if (!input.isByok) {
    return input.uncachedCostMicroUsd
  }

  const { countByokRequestsMonthToDate } = await import('#/lib/usage.server')
  const byokRequestCountMonthToDate = await countByokRequestsMonthToDate(
    input.userId,
  )

  return computeChargedCostMicroUsd({
    isByok: true,
    uncachedCostMicroUsd: input.uncachedCostMicroUsd,
    waived: false,
    byokRequestCountMonthToDate,
  })
}
