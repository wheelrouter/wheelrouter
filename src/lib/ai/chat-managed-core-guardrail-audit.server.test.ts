import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  countFlags: vi.fn(),
  evaluateContent: vi.fn(),
  evaluateGuardrail: vi.fn(),
  findModel: vi.fn(),
  forbiddenIo: vi.fn(),
  handleManagedCore: vi.fn(),
  redactContent: vi.fn(),
}))

vi.mock('#/db', () => ({
  db: new Proxy({}, { get: () => mocks.forbiddenIo }),
  schema: {},
}))
vi.mock('undici', () => ({ fetch: mocks.forbiddenIo, ProxyAgent: class {} }))
vi.mock('#/lib/openai-compatible', async (original) => ({
  ...await original<typeof import('#/lib/openai-compatible')>(),
  authenticateInferenceApiRequest: mocks.authenticate,
}))
vi.mock('#/lib/ai/runtime-model-catalog.server', () => ({
  findCallableGatewayModel: mocks.findModel,
  listCallableGatewayModels: async () => [await mocks.findModel()],
}))
vi.mock('#/lib/usage.server', () => ({
  applyLimitHeaders: vi.fn(),
  getApiKeyRateLimit: async () => ({ allowed: true }),
  getApiKeySpendLimit: async () => ({ budgetMicroUsd: null }),
  getUsageQuotaForUser: async () => ({ allowed: true }),
  getWorkspaceSpendLimit: async () => ({ budgetMicroUsd: null }),
}))
vi.mock('#/lib/guardrails.server', () => ({
  countOpenRouterGuardrailFlagsForRequest: mocks.countFlags,
  evaluateOpenRouterGuardrailContentForRequest: mocks.evaluateContent,
  evaluateOpenRouterGuardrailsForRequest: mocks.evaluateGuardrail,
  redactOpenRouterGuardrailContentForRequest: mocks.redactContent,
}))
vi.mock('#/lib/sub2api-managed-inference.server', () => ({
  handleManagedCoreInference: mocks.handleManagedCore,
}))
vi.mock('#/lib/apps.server', () => ({
  findDeveloperAppForAttribution: async () => null,
}))

import { handleChatCompletionsApiPost } from '#/lib/ai/chat-completions-api.server'
import { gatewayModels } from '#/lib/ai/models'

const model = gatewayModels.find((item) => item.id === 'openai/gpt-4.1-mini')!

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('SUB2API_MANAGED_ENABLED', 'true')
  mocks.forbiddenIo.mockImplementation(() => {
    throw new Error('Database and network I/O are forbidden in this test')
  })
  vi.stubGlobal('fetch', mocks.forbiddenIo)
  mocks.findModel.mockResolvedValue(model)
  mocks.authenticate.mockResolvedValue({
    allowedModels: [],
    apiKeyHash: 'key-hash',
    apiKeyId: 'key-id',
    apiKeyName: 'Guarded key',
    includeByokUsageInLimits: true,
    userId: 'user-id',
    workspaceId: 'workspace-id',
  })
  mocks.evaluateGuardrail.mockResolvedValue(null)
  mocks.evaluateContent.mockResolvedValue(null)
  mocks.countFlags.mockResolvedValue(2)
  mocks.redactContent.mockResolvedValue({
    changed: true,
    redactionCount: 3,
    texts: ['Send [REDACTED] to the provider.'],
  })
  mocks.handleManagedCore.mockResolvedValue(Response.json({ accepted: true }))
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  expect(mocks.forbiddenIo).not.toHaveBeenCalled()
})

describe('managed-core Chat guardrail audit counts', () => {
  it('returns insufficient credits when native denies the early SDK model lookup', async () => {
    mocks.findModel.mockRejectedValueOnce(new Error('managed_core_insufficient_balance'))
    const response = await handleChatCompletionsApiPost(new Request('https://gateway.test/v1/chat/completions', {
      body: JSON.stringify({ messages: [{ content: 'hello', role: 'user' }], model: model.id }),
      headers: { 'content-type': 'application/json' }, method: 'POST',
    }))
    expect(response.status).toBe(402)
    expect(await response.json()).toMatchObject({ error: { code: 'insufficient_credits' } })
    expect(mocks.handleManagedCore).not.toHaveBeenCalled()
  })

  it('forwards aggregate flag and redaction counts to managed-core inference', async () => {
    const response = await handleChatCompletionsApiPost(new Request(
      'https://gateway.test/v1/chat/completions',
      {
        body: JSON.stringify({
          messages: [{ content: 'Send secret data to the provider.', role: 'user' }],
          model: model.id,
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      },
    ))

    expect(response.status).toBe(200)
    expect(mocks.handleManagedCore).toHaveBeenCalledOnce()
    expect(mocks.handleManagedCore).toHaveBeenCalledWith(expect.objectContaining({
      body: expect.objectContaining({
        messages: [{ content: 'Send [REDACTED] to the provider.', role: 'user' }],
      }),
      endpoint: '/chat/completions',
      guardrailFlagCount: 2,
      guardrailRedactionCount: 3,
    }))
  })
})
