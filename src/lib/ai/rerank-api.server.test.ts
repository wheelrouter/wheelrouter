import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('#/lib/api-keys.server', () => ({
  findUserIdByApiKey: vi.fn(),
}))

const { findUserIdByApiKey } = vi.mocked(await import('#/lib/api-keys.server'))
const { handleRerankApiPost, validateRerankRequestBodyForTest } = await import(
  '#/lib/ai/rerank-api.server'
)

describe('Rerank API compatibility', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('validates the official required request fields before adapter dispatch', async () => {
    const result = validateRerankRequestBodyForTest({
      documents: ['Paris is the capital of France.'],
      model: 'cohere/rerank-v3.5',
      query: 'capital of France',
      top_n: 1,
    })

    expect(result).toEqual({
      documents: ['Paris is the capital of France.'],
      model: 'cohere/rerank-v3.5',
      provider: undefined,
      query: 'capital of France',
      top_n: 1,
    })
  })

  it('rejects malformed documents with an OpenAI-compatible error', async () => {
    const result = validateRerankRequestBodyForTest({
      documents: ['valid', ''],
      model: 'cohere/rerank-v3.5',
      query: 'capital of France',
    })

    expect(result).toBeInstanceOf(Response)
    const body = await (result as Response).json()

    expect((result as Response).status).toBe(400)
    expect(body.error).toMatchObject({
      code: 'invalid_document',
      param: 'documents.1',
      type: 'invalid_request_error',
    })
  })

  it('authenticates and returns a stable 501 while the adapter is uncertified', async () => {
    findUserIdByApiKey.mockResolvedValue({
      allowedModels: [],
      apiKeyId: 'key_123',
      apiKeyHash: 'hash_123',
      apiKeyName: 'Rerank key',
      creatorUserId: 'user_123',
      budgetResetInterval: 'monthly',
      canManageKeys: false,
      expiresAt: null,
      includeByokUsageInLimits: true,
      lastUsedAt: null,
      monthlyBudgetMicroUsd: null,
      requestsPerMinute: 1000,
      userId: 'user_123',
      workspaceId: null,
    })

    const response = await handleRerankApiPost(
      new Request('https://gateway.example/rerank', {
        body: JSON.stringify({
          documents: ['Paris is the capital of France.'],
          model: 'cohere/rerank-v3.5',
          query: 'capital of France',
        }),
        headers: {
          authorization: 'Bearer sk-agw_test',
          'content-type': 'application/json',
        },
        method: 'POST',
      }),
    )
    const body = await response.json()

    expect(response.status).toBe(501)
    expect(body.error.code).toBe('unsupported_openrouter_endpoint')
  })
})
