import { describe, expect, it } from 'vitest'

import {
  BYOK_FREE_MONTHLY_REQUESTS,
  calculateByokPlatformFee,
} from '#/lib/byok-platform-fee'

describe('BYOK platform fee policy', () => {
  it('does not charge platform fees inside the free monthly request allowance', () => {
    expect(
      calculateByokPlatformFee({
        providerCostMicroUsd: 10_000_000,
        requestCountMonthToDate: 999_999,
      }),
    ).toMatchObject({
      billableRequests: 0,
      feeMicroUsd: 0,
      freeRequestsRemaining: 1,
    })
  })

  it('charges five percent after the free request allowance is exhausted', () => {
    expect(
      calculateByokPlatformFee({
        providerCostMicroUsd: 10_000_000,
        requestCountMonthToDate: BYOK_FREE_MONTHLY_REQUESTS,
      }).feeMicroUsd,
    ).toBe(500_000)
  })

  it('prorates batches that cross the free request boundary', () => {
    const result = calculateByokPlatformFee({
      providerCostMicroUsd: 1_000_000,
      requestCountForCharge: 10,
      requestCountMonthToDate: BYOK_FREE_MONTHLY_REQUESTS - 4,
    })

    expect(result.billableRequests).toBe(6)
    expect(result.feeMicroUsd).toBe(30_000)
  })
})
