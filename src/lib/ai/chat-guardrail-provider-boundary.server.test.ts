import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  evaluateGuardrail: vi.fn(),
  handleChat: vi.fn(),
  logRejection: vi.fn(),
  providerDispatch: vi.fn(),
}))

vi.mock('#/lib/openai-compatible', async (original) => ({
  ...await original<typeof import('#/lib/openai-compatible')>(),
  authenticateInferenceApiRequest: mocks.authenticate,
}))
vi.mock('#/lib/ai/runtime-model-catalog.server', async () => {
  const { gatewayModels } = await import('#/lib/ai/models')
  return {
    listCallableGatewayModels: async () => [
      gatewayModels.find((item) => item.id === 'openai/gpt-4.1-mini')!,
    ],
  }
})
vi.mock('#/lib/usage.server', () => ({
  getApiKeyRateLimit: async () => ({ allowed: true }),
  getUsageQuotaForUser: async () => ({ allowed: true }),
  getApiKeySpendLimit: async () => ({ budgetMicroUsd: null }),
  getWorkspaceSpendLimit: async () => ({ budgetMicroUsd: null }),
  logUsageRejectionEvent: mocks.logRejection,
}))
vi.mock('#/lib/guardrails.server', () => ({
  countOpenRouterGuardrailFlagsForRequest: async () => 0,
  evaluateOpenRouterGuardrailsForRequest: mocks.evaluateGuardrail,
  evaluateOpenRouterGuardrailContentForRequest: async () => null,
  redactOpenRouterGuardrailContentForRequest: async ({ inputTexts }: { inputTexts: ReadonlyArray<string> }) => ({ changed: false, redactionCount: 0, texts: inputTexts }),
}))
vi.mock('#/lib/credits.server', () => ({
  hasSufficientCredits: async () => ({ allowed: true }),
}))
vi.mock('#/lib/ai/chat-completions.server', () => ({
  handleChatCompletion: mocks.handleChat,
}))

import { handleChatCompletionsApiPost } from '#/lib/ai/chat-completions-api.server'
import { gatewayModels } from '#/lib/ai/models'
import type { handleChatCompletion } from '#/lib/ai/chat-completions.server'

const model = gatewayModels.find((item) => item.id === 'openai/gpt-4.1-mini')!

beforeEach(() => {
  vi.clearAllMocks()
  mocks.authenticate.mockResolvedValue({
    allowedModels: [],
    apiKeyHash: 'key-hash',
    apiKeyId: 'key-id',
    apiKeyName: 'Guarded key',
    includeByokUsageInLimits: true,
    userId: 'user-id',
    workspaceId: 'workspace-id',
  })
  mocks.evaluateGuardrail
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({
      code: 'guardrail_provider_not_allowed',
      guardrailId: 'guardrail-id',
      guardrailName: 'Production routes',
      message: 'Guardrail "Production routes" does not allow provider anthropic.',
    })
  mocks.logRejection.mockResolvedValue({ id: 'generation-rejected' })
  mocks.handleChat.mockImplementation(
    async (...[, context]: Parameters<typeof handleChatCompletion>) => {
      await context?.beforeAttempt?.({
        credential: null,
        model,
        route: {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
      })
      mocks.providerDispatch()
      return Response.json({ choices: [] })
    },
  )
})

describe('Chat guardrail enforcement at the provider boundary', () => {
  it('fails closed on the selected route before reservation or provider dispatch', async () => {
    const response = await handleChatCompletionsApiPost(
      new Request('https://gateway.test/v1/chat/completions', {
        body: JSON.stringify({
          messages: [{ content: 'hello', role: 'user' }],
          model: model.id,
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      }),
    )

    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toEqual({
      error: {
        code: 'guardrail_provider_not_allowed',
        message:
          'Guardrail "Production routes" does not allow provider anthropic.',
        param: null,
        type: 'permission_error',
      },
    })
    expect(response.headers.get('x-guardrail-id')).toBe('guardrail-id')
    expect(response.headers.get('x-guardrail-name')).toBe('Production routes')
    expect(response.headers.get('x-generation-id')).toBe('generation-rejected')
    expect(mocks.evaluateGuardrail).toHaveBeenLastCalledWith({
      apiKeyHash: 'key-hash',
      estimatedCostMicroUsd: expect.any(Number),
      modelId: model.id,
      provider: 'anthropic',
      userId: 'user-id',
    })
    expect(mocks.providerDispatch).not.toHaveBeenCalled()
    expect(mocks.logRejection).toHaveBeenCalledWith(
      expect.objectContaining({
        errorMessage: 'guardrail_provider_not_allowed',
        statusCode: 403,
        workspaceId: 'workspace-id',
      }),
    )
  })
})
