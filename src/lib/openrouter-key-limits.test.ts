import { describe, expect, it } from 'vitest'

import { createOpenRouterKeyLimitsEnvelope } from '#/lib/openrouter-key-limits'

describe('createOpenRouterKeyLimitsEnvelope', () => {
  it('formats OpenRouter-compatible usage, limit, rate limit, and BYOK fields', () => {
    const envelope = createOpenRouterKeyLimitsEnvelope({
      creatorUserId: 'user_123',
      disabled: true,
      expiresAt: '2027-12-31T23:59:59.000Z',
      includeByokUsageInLimits: false,
      isFreeTier: true,
      isManagementKey: true,
      label: 'Production key',
      limitMicroUsd: 10_000_000,
      resetInterval: 'weekly',
      rateLimit: {
        limit: 60,
        remaining: 59,
        resetSeconds: 30,
      },
      remainingMicroUsd: 9_500_000,
      usage: {
        all_time: { byokCostMicroUsd: 200_000, costMicroUsd: 500_000 },
        daily: { byokCostMicroUsd: 5_000, costMicroUsd: 10_000 },
        monthly: { byokCostMicroUsd: 200_000, costMicroUsd: 500_000 },
        weekly: { byokCostMicroUsd: 80_000, costMicroUsd: 120_000 },
      },
    })

    expect(envelope).toMatchObject({
      byok_usage: 0.2,
      byok_usage_daily: 0.005,
      byok_usage_monthly: 0.2,
      byok_usage_weekly: 0.08,
      creator_user_id: 'user_123',
      disabled: true,
      expires_at: '2027-12-31T23:59:59.000Z',
      include_byok_in_limit: false,
      include_byok_usage_in_limits: false,
      is_free_tier: true,
      is_management_key: true,
      is_provisioning_key: true,
      label: 'Production key',
      limit: 10,
      limit_exhausted: false,
      limit_micro_usd: 10_000_000,
      limit_remaining: 9.5,
      limit_remaining_micro_usd: 9_500_000,
      limit_reset: 'weekly',
      usage: 0.5,
      usage_daily: 0.01,
      usage_monthly: 0.5,
      usage_weekly: 0.12,
    })
    expect(envelope.rate_limit).toEqual({
      interval: '1m',
      note: 'OpenRouter-compatible deprecated rate limit shape; gateway-specific fields are included for precision.',
      requests: 60,
      requests_per_minute: 60,
      remaining: 59,
      reset_seconds: 30,
    })
  })

  it('marks finite limits as exhausted when no micro-dollar budget remains', () => {
    const envelope = createOpenRouterKeyLimitsEnvelope({
      includeByokUsageInLimits: true,
      isFreeTier: false,
      label: 'Spent key',
      limitMicroUsd: 1_000_000,
      remainingMicroUsd: 0,
      usage: {
        all_time: { costMicroUsd: 1_000_000 },
        daily: { costMicroUsd: 1_000_000 },
        monthly: { costMicroUsd: 1_000_000 },
        weekly: { costMicroUsd: 1_000_000 },
      },
    })

    expect(envelope.limit_exhausted).toBe(true)
    expect(envelope.limit_micro_usd).toBe(1_000_000)
    expect(envelope.limit_remaining_micro_usd).toBe(0)
  })
  it('preserves unknown costs per window without hiding established zero', () => {
    const unknown = { costMicroUsd: 0, byokCostMicroUsd: 0, unknownCostRequests: 1, unknownByokCostRequests: 1 }
    const envelope = createOpenRouterKeyLimitsEnvelope({
      includeByokUsageInLimits: true, isFreeTier: false, label: 'Incomplete key',
      limitMicroUsd: 1_000_000, remainingMicroUsd: 0,
      usage: { all_time: unknown, daily: { costMicroUsd: 0 }, weekly: unknown, monthly: unknown },
    })
    expect(envelope).toMatchObject({
      usage: null, usage_daily: 0, usage_weekly: null, usage_monthly: null,
      byok_usage: null, byok_usage_daily: 0, byok_usage_weekly: null, byok_usage_monthly: null,
      limit_exhausted: true, limit_remaining: 0,
    })
  })

})
