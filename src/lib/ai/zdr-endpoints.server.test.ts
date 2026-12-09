import { beforeEach, describe, expect, it, vi } from 'vitest'

import { handleZdrEndpointsRequest } from '#/lib/ai/zdr-endpoints.server'

vi.mock('#/lib/api-keys.server', () => ({
  findUserIdByApiKey: vi.fn(),
}))

const { findUserIdByApiKey } = vi.mocked(await import('#/lib/api-keys.server'))

describe('handleZdrEndpointsRequest', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('requires a bearer key', async () => {
    const response = await handleZdrEndpointsRequest(
      new Request('https://gateway.example/api/v1/endpoints/zdr'),
    )

    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'missing_api_key' },
    })
  })

  it('returns a truthful ZDR preview scoped to the current key', async () => {
    findUserIdByApiKey.mockResolvedValue({
      allowedModels: ['openai/gpt-4.1-mini'],
      apiKeyId: 'key_123',
      apiKeyHash: 'hash_123',
      apiKeyName: 'Preview key',
      creatorUserId: 'user_123',
      budgetResetInterval: 'monthly',
      canManageKeys: false,
      expiresAt: null,
      includeByokUsageInLimits: true,
      lastUsedAt: null,
      monthlyBudgetMicroUsd: null,
      requestsPerMinute: 60,
      userId: 'user_123',
      workspaceId: null,
    })

    const response = await handleZdrEndpointsRequest(
      new Request('https://gateway.example/api/v1/endpoints/zdr', {
        headers: { authorization: 'Bearer sk-agw_test' },
      }),
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body).toEqual({ data: [] })
  })
})
