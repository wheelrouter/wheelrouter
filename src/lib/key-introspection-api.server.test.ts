import { describe, expect, it, vi } from 'vitest'

vi.mock('#/lib/ai/models', () => ({
  listOpenAICompatibleModels: vi.fn(() => ({ data: [{ id: 'model_1' }] })),
}))

vi.mock('#/lib/openai-compatible', () => ({
  authenticateApiRequest: vi.fn(async () => ({
    allowedModels: null,
    apiKeyId: 'internal_uuid',
    apiKeyName: 'Production key',
    budgetResetInterval: 'monthly',
    canManageKeys: true,
    creatorUserId: 'member_456',
    expiresAt: null,
    includeByokUsageInLimits: true,
    lastUsedAt: null,
    monthlyBudgetMicroUsd: null,
    requestsPerMinute: 60,
    userId: 'user_123',
  })),
}))

vi.mock('#/lib/credits.server', () => ({
  getOrCreateCreditWallet: vi.fn(async () => ({ balanceMicroUsd: 10_000_000 })),
}))

const usageWindow = {
  byokCostMicroUsd: 0,
  costMicroUsd: 0,
  errors: 0,
  requests: 0,
  tokens: 0,
}

vi.mock('#/lib/usage.server', () => ({
  applyLimitHeaders: vi.fn(),
  getApiKeyRateLimit: vi.fn(async () => ({
    limit: 60,
    remaining: 59,
    resetSeconds: 30,
  })),
  getApiKeySpendLimit: vi.fn(async () => ({
    budgetMicroUsd: null,
    costMicroUsd30d: 0,
    remainingMicroUsd: null,
    resetInterval: 'monthly',
  })),
  getApiKeyUsageBreakdown: vi.fn(async () => ({
    top_models: [],
    top_providers: [],
  })),
  getApiKeyUsageWindows: vi.fn(async () => ({
    all_time: usageWindow,
    daily: usageWindow,
    monthly: usageWindow,
    weekly: usageWindow,
  })),
  getUsageQuotaForUser: vi.fn(async () => ({
    costMicroUsd30d: 0,
    dailyRequestLimit: null,
    dailyRequestsRemaining: null,
    monthlyCostLimitMicroUsd: null,
    monthlyCostRemainingMicroUsd: null,
    requestsToday: 0,
  })),
}))

import { handleKeyIntrospectionRequest } from '#/lib/key-introspection-api.server'

describe('handleKeyIntrospectionRequest', () => {
  it('does not expose the internal API-key UUID', async () => {
    const response = await handleKeyIntrospectionRequest(
      new Request('https://gateway.example/api/v1/key'),
    )
    const body = (await response.json()) as Record<string, unknown>

    expect(response.status).toBe(200)
    expect(body).toMatchObject({
      data: { creator_user_id: 'member_456' },
      name: 'Production key',
      object: 'key',
      status: 'active',
    })
    expect(body).not.toHaveProperty('id')
    expect(JSON.stringify(body)).not.toContain('internal_uuid')
  })
})

it('preserves incomplete used amounts in the quota and monthly budget projections', async () => {
  const { getApiKeySpendLimit, getUsageQuotaForUser } = await import('#/lib/usage.server')
  vi.mocked(getApiKeySpendLimit).mockResolvedValueOnce({ allowed: false, budgetMicroUsd: 100, costMicroUsd30d: 5, remainingMicroUsd: 0, resetInterval: 'monthly', unknownCostRequests: 1 })
  vi.mocked(getUsageQuotaForUser).mockResolvedValueOnce({ allowed: false, costMicroUsd30d: 5, unknownCostRequests: 1, dailyRequestLimit: 100, requestsToday: 1, dailyRequestsRemaining: 99, monthlyCostLimitMicroUsd: 100, monthlyCostRemainingMicroUsd: 0, reason: 'monthly_cost_limit' })
  const body = await (await handleKeyIntrospectionRequest(new Request('http://gateway.test/v1/key'))).json()
  expect(body.quota).toMatchObject({ monthly_cost_used_micro_usd: null, known_monthly_cost_used_micro_usd: 5, unknown_cost_requests: 1 })
  expect(body.monthly_budget).toMatchObject({ used_micro_usd: null, known_used_micro_usd: 5, unknown_cost_requests: 1, remaining_micro_usd: 0 })
})
