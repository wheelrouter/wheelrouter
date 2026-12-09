import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('#/lib/api-keys.server', () => ({
  findUserIdByApiKey: vi.fn(),
}))

vi.mock('#/lib/generation-content.server', () => ({
  getGenerationContentForUser: vi.fn(),
}))

const { findUserIdByApiKey } = vi.mocked(await import('#/lib/api-keys.server'))
const { getGenerationContentForUser } = vi.mocked(
  await import('#/lib/generation-content.server'),
)
const { handleGenerationContentRequest } = await import(
  '#/lib/ai/generation-content-api.server'
)

describe('generation content API', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('requires a management key', async () => {
    mockApiKey(false)

    const response = await handleGenerationContentRequest(
      new Request('https://gateway.example/generation/content?id=gen_123', {
        headers: { authorization: 'Bearer sk-agw_regular' },
      }),
    )
    const body = await response.json()

    expect(response.status).toBe(403)
    expect(body.error.code).toBe('management_permission_required')
    expect(getGenerationContentForUser).not.toHaveBeenCalled()
  })

  it('returns stored generation content for the authenticated account', async () => {
    mockApiKey(true)
    getGenerationContentForUser.mockResolvedValue({
      data: {
        input: { messages: [{ content: 'Hi', role: 'user' }] },
        output: { completion: 'Hello.', reasoning: null },
      },
      generation_id: 'gen_123',
      created_at: '2026-05-27T00:00:00.000Z',
      expires_at: null,
    })

    const response = await handleGenerationContentRequest(
      new Request('https://gateway.example/generation/content?id=gen_123', {
        headers: { authorization: 'Bearer sk-agw_management' },
      }),
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(getGenerationContentForUser).toHaveBeenCalledWith({
      generationId: 'gen_123',
      userId: 'user_123',
    })
    expect(body.data.output.completion).toBe('Hello.')
  })
})

function mockApiKey(canManageKeys: boolean) {
  findUserIdByApiKey.mockResolvedValue({
    allowedModels: [],
    apiKeyId: canManageKeys ? 'key_management' : 'key_regular',
    apiKeyHash: canManageKeys ? 'hash_management' : 'hash_regular',
    apiKeyName: canManageKeys ? 'Management key' : 'Regular key',
    creatorUserId: 'user_123',
    budgetResetInterval: 'monthly',
    canManageKeys,
    expiresAt: null,
    includeByokUsageInLimits: true,
    lastUsedAt: null,
    monthlyBudgetMicroUsd: null,
    requestsPerMinute: 1000,
    userId: 'user_123',
    workspaceId: null,
  })
}
