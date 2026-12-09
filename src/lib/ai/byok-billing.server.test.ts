import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  computeChargedCostMicroUsd,
  resolveChargedCostMicroUsd,
} from '#/lib/ai/byok-billing.server'
import {
  BYOK_FREE_MONTHLY_REQUESTS,
  calculateByokPlatformFee,
} from '#/lib/byok-platform-fee'

// Mock the usage module so resolveChargedCostMicroUsd's dynamic import does not
// pull in the Drizzle/db connection; we only need to control the MTD count.
const countByokRequestsMonthToDate = vi.fn<() => Promise<number>>()
vi.mock('#/lib/usage.server', () => ({
  countByokRequestsMonthToDate: () => countByokRequestsMonthToDate(),
}))

const PROVIDER_COST = 10_000_000

describe('computeChargedCostMicroUsd', () => {
  it('(a) charges 0 for a BYOK request inside the free monthly allowance', () => {
    expect(
      computeChargedCostMicroUsd({
        isByok: true,
        uncachedCostMicroUsd: PROVIDER_COST,
        waived: false,
        byokRequestCountMonthToDate: BYOK_FREE_MONTHLY_REQUESTS - 1,
      }),
    ).toBe(0)
  })

  it('(b) charges the 5% platform fee once the free allowance is exhausted', () => {
    const expectedFee = calculateByokPlatformFee({
      providerCostMicroUsd: PROVIDER_COST,
      requestCountMonthToDate: BYOK_FREE_MONTHLY_REQUESTS,
    }).feeMicroUsd

    expect(
      computeChargedCostMicroUsd({
        isByok: true,
        uncachedCostMicroUsd: PROVIDER_COST,
        waived: false,
        byokRequestCountMonthToDate: BYOK_FREE_MONTHLY_REQUESTS,
      }),
    ).toBe(expectedFee)
    // Sanity: fee is 5% of the provider cost, ~20x cheaper than full price.
    expect(expectedFee).toBe(PROVIDER_COST * 0.05)
  })

  it('(c) charges the full provider cost for a non-BYOK request (unchanged)', () => {
    expect(
      computeChargedCostMicroUsd({
        isByok: false,
        uncachedCostMicroUsd: PROVIDER_COST,
        waived: false,
        byokRequestCountMonthToDate: BYOK_FREE_MONTHLY_REQUESTS,
      }),
    ).toBe(PROVIDER_COST)
  })

  it('(d) charges 0 when a BYOK (over-allowance) request is waived by cache/zero-completion', () => {
    expect(
      computeChargedCostMicroUsd({
        isByok: true,
        uncachedCostMicroUsd: PROVIDER_COST,
        waived: true,
        byokRequestCountMonthToDate: BYOK_FREE_MONTHLY_REQUESTS,
      }),
    ).toBe(0)
  })

  it('waives non-BYOK requests too (cache-hit / zero-completion)', () => {
    expect(
      computeChargedCostMicroUsd({
        isByok: false,
        uncachedCostMicroUsd: PROVIDER_COST,
        waived: true,
        byokRequestCountMonthToDate: 0,
      }),
    ).toBe(0)
  })
})

describe('resolveChargedCostMicroUsd', () => {
  beforeEach(() => {
    countByokRequestsMonthToDate.mockReset()
  })

  it('does not query the MTD count for non-BYOK requests', async () => {
    const charged = await resolveChargedCostMicroUsd({
      isByok: false,
      uncachedCostMicroUsd: PROVIDER_COST,
      waived: false,
      userId: 'user_1',
    })

    expect(charged).toBe(PROVIDER_COST)
    expect(countByokRequestsMonthToDate).not.toHaveBeenCalled()
  })

  it('does not query the MTD count when waived', async () => {
    const charged = await resolveChargedCostMicroUsd({
      isByok: true,
      uncachedCostMicroUsd: PROVIDER_COST,
      waived: true,
      userId: 'user_1',
    })

    expect(charged).toBe(0)
    expect(countByokRequestsMonthToDate).not.toHaveBeenCalled()
  })

  it('charges 0 for a BYOK request under the free allowance (mocked count)', async () => {
    countByokRequestsMonthToDate.mockResolvedValue(500_000)

    const charged = await resolveChargedCostMicroUsd({
      isByok: true,
      uncachedCostMicroUsd: PROVIDER_COST,
      waived: false,
      userId: 'user_1',
    })

    expect(charged).toBe(0)
    expect(countByokRequestsMonthToDate).toHaveBeenCalledTimes(1)
  })

  it('charges the 5% fee for a BYOK request over the free allowance (mocked count)', async () => {
    countByokRequestsMonthToDate.mockResolvedValue(BYOK_FREE_MONTHLY_REQUESTS)

    const charged = await resolveChargedCostMicroUsd({
      isByok: true,
      uncachedCostMicroUsd: PROVIDER_COST,
      waived: false,
      userId: 'user_1',
    })

    expect(charged).toBe(PROVIDER_COST * 0.05)
  })
})
