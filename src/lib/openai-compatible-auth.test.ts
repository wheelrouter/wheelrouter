import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('#/lib/api-keys.server', () => ({
  findUserIdByApiKey: vi.fn(),
}))

const { findUserIdByApiKey } = vi.mocked(await import('#/lib/api-keys.server'))
const { authenticateApiRequest, authenticateInferenceApiRequest } = await import(
  '#/lib/openai-compatible'
)

describe('authenticateApiRequest', () => {
  beforeEach(() => {
    findUserIdByApiKey.mockReset()
  })

  it('rejects expired API keys with an OpenAI-compatible auth error', async () => {
    findUserIdByApiKey.mockResolvedValue({ expired: true })

    const response = await authenticateApiRequest(
      new Request('http://localhost/v1/models', {
        headers: { authorization: 'Bearer sk-agw_expired' },
      }),
    )

    expect(response).toBeInstanceOf(Response)
    expect((response as Response).status).toBe(401)
    await expect((response as Response).json()).resolves.toEqual({
      error: {
        code: 'expired_api_key',
        message: 'API key is expired.',
        param: null,
        type: 'authentication_error',
      },
    })
  })

  it('rejects management keys from inference endpoints', async () => {
    findUserIdByApiKey.mockResolvedValue({
      allowedModels: [],
      apiKeyHash: 'hash_management',
      apiKeyId: 'key_management',
      apiKeyName: 'Management key',
      creatorUserId: 'user_123',
      budgetResetInterval: 'monthly',
      canManageKeys: true,
      expiresAt: null,
      includeByokUsageInLimits: false,
      lastUsedAt: null,
      monthlyBudgetMicroUsd: null,
      requestsPerMinute: null,
      userId: 'user_123',
      workspaceId: null,
    })

    const response = await authenticateInferenceApiRequest(
      new Request('http://localhost/v1/chat/completions', {
        headers: { authorization: 'Bearer sk-agw_management' },
      }),
    )

    expect(response).toBeInstanceOf(Response)
    expect((response as Response).status).toBe(403)
    await expect((response as Response).json()).resolves.toEqual({
      error: {
        code: 'permission_denied',
        message: 'Management API keys cannot be used for inference.',
        param: null,
        type: 'permission_error',
      },
    })
  })
})
