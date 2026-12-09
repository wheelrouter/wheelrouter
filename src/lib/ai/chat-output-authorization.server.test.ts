import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(), findModel: vi.fn(), reserveTokens: vi.fn(),
  prepareBilling: vi.fn(), fetch: vi.fn(), handleChat: vi.fn(),
}))
vi.mock('#/lib/openai-compatible', async (original) => ({
  ...await original<typeof import('#/lib/openai-compatible')>(),
  authenticateInferenceApiRequest: mocks.authenticate,
}))
vi.mock('#/lib/ai/runtime-model-catalog.server', () => ({
  listCallableGatewayModels: async () => [await mocks.findModel()],
}))
vi.mock('#/lib/usage.server', () => ({
  getApiKeyRateLimit: async () => ({ allowed: true }),
  getUsageQuotaForUser: async () => ({ allowed: true }),
  getApiKeySpendLimit: async () => ({ budgetMicroUsd: null }),
  getWorkspaceSpendLimit: async () => ({ budgetMicroUsd: null }),
}))
vi.mock('#/lib/guardrails.server', () => ({
  countOpenRouterGuardrailFlagsForRequest: async () => 0,
  evaluateOpenRouterGuardrailsForRequest: async () => null,
  evaluateOpenRouterGuardrailContentForRequest: async () => null,
  redactOpenRouterGuardrailContentForRequest: async ({ inputTexts }: { inputTexts: ReadonlyArray<string> }) => ({ changed: false, redactionCount: 0, texts: inputTexts }),
}))
vi.mock('#/lib/credits.server', () => ({ hasSufficientCredits: async () => ({ allowed: true }) }))
vi.mock('#/lib/api-key-token-limit.server', async (original) => ({
  ...await original<typeof import('#/lib/api-key-token-limit.server')>(),
  reserveApiKeyTokens: mocks.reserveTokens,
  markApiKeyTokenReservationDispatched: async () => {},
  finalizeApiKeyTokenReservation: async () => {},
}))
vi.mock('#/lib/inference-billing/platform-credit-reservation.server', async (original) => ({
  ...await original<typeof import('#/lib/inference-billing/platform-credit-reservation.server')>(),
  preparePlatformBillingReservation: mocks.prepareBilling,
}))
vi.mock('#/lib/inference-billing/non-streaming-persistence.server', async (original) => ({
  ...await original<typeof import('#/lib/inference-billing/non-streaming-persistence.server')>(),
  markInferenceBillingAttemptDispatched: async () => {},
  markInferenceBillingPendingReconciliation: async () => {},
}))
vi.mock('#/lib/ai/chat-completions.server', () => ({ handleChatCompletion: mocks.handleChat }))
vi.mock('undici', () => ({ fetch: mocks.fetch, ProxyAgent: class {} }))

import {
  handleChatCompletionsApiPost, estimateChatAuthorizationPromptTokens,
} from '#/lib/ai/chat-completions-api.server'
import { gatewayModels, estimateModelCostMicroUsd } from '#/lib/ai/models'
import type { handleChatCompletion } from '#/lib/ai/chat-completions.server'
import { executeChatCompletionRoute } from '#/lib/provider-adapters/chat-completions.server'

const model = gatewayModels.find((item) => item.id === 'openai/gpt-4.1-mini')!
const stoppedAfterDispatch = new Error('fixture stops before settlement')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.authenticate.mockResolvedValue({
    apiKeyId: 'key', apiKeyHash: 'hash', apiKeyName: 'fixture', userId: 'user',
    workspaceId: null, allowedModels: [], includeByokUsageInLimits: true,
  })
  mocks.findModel.mockResolvedValue(model)
  mocks.reserveTokens.mockResolvedValue({ created: true })
  mocks.prepareBilling.mockResolvedValue({ reservationCreated: true })
  mocks.fetch.mockResolvedValue(Response.json({ choices: [] }))
  mocks.handleChat.mockImplementation(async (...[body, context]: Parameters<typeof handleChatCompletion>) => {
    const route = { provider: 'openai' as const, upstreamModel: typeof body.test_upstream_model === 'string' ? body.test_upstream_model : 'gpt-4.1-mini' }
    await context?.beforeAttempt?.({ credential: null, model, route })
    await executeChatCompletionRoute({ body, gatewayModelId: model.id, route, byokCredential: { apiKey: 'fixture-key' } })
    // Isolate provider-bound authorization from the separately tested settlement transaction.
    throw stoppedAfterDispatch
  })
})

function request(extra: Record<string, unknown>) {
  return new Request('https://gateway.test/v1/chat/completions', {
    method: 'POST', body: JSON.stringify({ model: model.id, messages: [{ role: 'user', content: 'hello' }], ...extra }),
    headers: { 'content-type': 'application/json' },
  })
}

describe('Chat output authorization at the provider boundary', () => {
  it.each([
    [{}, 'max_tokens', 1024],
    [{ n: 1 }, 'max_tokens', 1024],
    [{ stream: true }, 'max_tokens', 1024],
    [{ max_tokens: null, max_completion_tokens: null }, 'max_tokens', 1024],
    [{ max_tokens: 4096 }, 'max_tokens', 4096],
    [{ max_completion_tokens: 4096 }, 'max_completion_tokens', 4096],
    [{ max_tokens: 4096, max_completion_tokens: 4096 }, 'max_completion_tokens', 4096],
    [{ test_upstream_model: 'gpt-5.6-sol' }, 'max_completion_tokens', 1024],
  ] as const)('uses the same output cap for TPM, credits and the outgoing payload: %j', async (extra, field, cap) => {
    const incoming = request(extra)
    const originalBody = await incoming.clone().json()
    await expect(handleChatCompletionsApiPost(incoming)).rejects.toBe(stoppedAfterDispatch)
    const payload = JSON.parse(mocks.fetch.mock.calls[0]![1].body)
    expect(payload[field]).toBe(cap)
    expect(payload[field === 'max_tokens' ? 'max_completion_tokens' : 'max_tokens']).toBeUndefined()
    const promptTokens = estimateChatAuthorizationPromptTokens(originalBody)
    expect(mocks.reserveTokens).toHaveBeenCalledWith(expect.objectContaining({ estimatedTokens: promptTokens + cap }))
    expect(mocks.prepareBilling.mock.calls[0]![0].terms.authorizedPlatformChargeMicroUsd).toBe(
      estimateModelCostMicroUsd({ model, promptTokens, completionTokens: cap }),
    )
  })

  it.each([false, true])('retains the first hold and returns stable 503 before another platform dispatch (stream=%s)', async (stream) => {
    mocks.fetch.mockResolvedValueOnce(Response.json({ error: { message: 'busy' } }, { status: 503 }))
    mocks.handleChat.mockImplementation(async (...[body, context]: Parameters<typeof handleChatCompletion>) => {
      const route = { provider: 'openai' as const, upstreamModel: 'gpt-4.1-mini' }
      await context?.beforeAttempt?.({ credential: null, model, route })
      await executeChatCompletionRoute({ body, gatewayModelId: model.id, route, byokCredential: { apiKey: 'fixture-key' } })
      await context?.beforeAttempt?.({ credential: null, model, route })
      throw new Error('second platform dispatch should be blocked')
    })
    const response = await handleChatCompletionsApiPost(request({ stream }))
    expect(response.status).toBe(503)
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'platform_attempt_pending_reconciliation' } })
    expect(mocks.fetch).toHaveBeenCalledTimes(1)
    expect(mocks.prepareBilling).toHaveBeenCalledTimes(1)
    expect(mocks.reserveTokens).toHaveBeenCalledTimes(1)
  })

  it.each([
    { n: 2 },
    { best_of: 2 },
    { max_tokens: 1, max_completion_tokens: 4096 },
    { max_tokens: 4096, max_completion_tokens: 1 },
  ])('rejects ambiguous output limits before authorization: %j', async (extra) => {
    const response = await handleChatCompletionsApiPost(request(extra))
    expect(response.status).toBe(400)
    expect(mocks.reserveTokens).not.toHaveBeenCalled()
    expect(mocks.fetch).not.toHaveBeenCalled()
  })
})
