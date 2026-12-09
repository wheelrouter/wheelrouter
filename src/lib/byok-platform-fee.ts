export const BYOK_FREE_MONTHLY_REQUESTS = 1_000_000
export const BYOK_PLATFORM_FEE_RATE = 0.05

export type ByokPlatformFeeInput = {
  providerCostMicroUsd: number
  requestCountMonthToDate: number
  requestCountForCharge?: number
}

export function calculateByokPlatformFee(input: ByokPlatformFeeInput) {
  const requestCountForCharge = Math.max(1, input.requestCountForCharge ?? 1)
  const freeRequestsRemaining = Math.max(
    BYOK_FREE_MONTHLY_REQUESTS - input.requestCountMonthToDate,
    0,
  )
  const billableRequests = Math.max(requestCountForCharge - freeRequestsRemaining, 0)

  if (billableRequests === 0 || input.providerCostMicroUsd <= 0) {
    return {
      billableRequests,
      feeMicroUsd: 0,
      freeRequestsRemaining,
      platformFeeRate: BYOK_PLATFORM_FEE_RATE,
    }
  }

  // BYOK platform fees are charged proportionally when a batch spans the free
  // monthly request allowance. Most chat completions are single-request batches,
  // but keeping the function batch-safe prevents future usage import jobs from
  // overcharging around the 1M request boundary.
  const billableCostShare = billableRequests / requestCountForCharge
  const billableCostMicroUsd = input.providerCostMicroUsd * billableCostShare

  return {
    billableRequests,
    feeMicroUsd: Math.round(billableCostMicroUsd * BYOK_PLATFORM_FEE_RATE),
    freeRequestsRemaining,
    platformFeeRate: BYOK_PLATFORM_FEE_RATE,
  }
}
