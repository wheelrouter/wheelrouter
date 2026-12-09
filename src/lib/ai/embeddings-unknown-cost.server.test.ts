import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ authenticate: vi.fn(), execute: vi.fn(), logUsage: vi.fn(), finalizeTokens: vi.fn() }))
vi.mock('#/lib/openai-compatible', async (original) => ({
  ...await original<typeof import('#/lib/openai-compatible')>(),
  authenticateInferenceApiRequest: mocks.authenticate,
}))
vi.mock('#/lib/ai/embedding-runtime.server', async (original) => ({
  ...await original<typeof import('#/lib/ai/embedding-runtime.server')>(),
  findCallableEmbeddingModel: async () => model,
  executeEmbeddingForModel: mocks.execute,
}))
vi.mock('#/lib/usage.server', () => ({
  getApiKeyRateLimit: async () => ({ allowed: true }),
  getUsageQuotaForUser: async () => ({ allowed: true }),
  getApiKeySpendLimit: async () => ({ allowed: true, budgetMicroUsd: null }),
  getWorkspaceSpendLimit: async () => ({ allowed: true, budgetMicroUsd: null }),
  logUsageEvent: mocks.logUsage,
  applyLimitHeaders: () => {},
}))
vi.mock('#/lib/guardrails.server', () => ({
  evaluateOpenRouterGuardrailsForRequest: async () => null,
  evaluateOpenRouterGuardrailContentForRequest: async () => null,
  countOpenRouterGuardrailFlagsForRequest: async () => 0,
  redactOpenRouterGuardrailContentForRequest: async (input: { inputTexts: string[] }) => ({
    changed: false, texts: input.inputTexts, redactionCount: 0,
  }),
}))
vi.mock('#/lib/api-key-token-limit.server', async (original) => ({
  ...await original<typeof import('#/lib/api-key-token-limit.server')>(),
  reserveApiKeyTokens: async () => ({ created: true }),
  markApiKeyTokenReservationDispatched: async () => {},
  finalizeApiKeyTokenReservation: mocks.finalizeTokens,
}))

import { handleEmbeddingsApiPost } from './embeddings-api.server'
import { findGatewayModel, estimateModelCostMicroUsd } from './models'
import type { executeEmbeddingForModel } from './embedding-runtime.server'

const model = findGatewayModel('openai/text-embedding-3-small')!
const credential = { id: 'credential-1', apiKey: 'fixture', label: 'test', isFallback: false, sortOrder: 0 }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.authenticate.mockResolvedValue({ apiKeyId: 'key', apiKeyHash: 'hash', userId: 'owner', workspaceId: 'workspace', allowedModels: [], includeByokUsageInLimits: true })
  mocks.logUsage.mockResolvedValue({ id: 'generation-1' })
  mocks.finalizeTokens.mockResolvedValue(undefined)
})

async function complete(usage: unknown, status = 200) {
  mocks.execute.mockImplementation(async (input: Parameters<typeof executeEmbeddingForModel>[0]) => {
    await input.beforeAttempt?.({ attemptIndex: 0, credential })
    return {
      credential,
      attempts: [{ byok: true, source: 'prioritized', status, latencyMs: 1 }],
      response: Response.json({ data: [{ embedding: [0.1], index: 0 }], ...(usage === undefined ? {} : { usage }) }, { status, headers: { 'x-request-id': 'upstream-evidence-1' } }),
    }
  })
  return handleEmbeddingsApiPost(new Request('https://gateway.test/v1/embeddings', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: model.id, input: 'hello' }),
  }))
}

describe('BYOK embedding unknown cost persistence', () => {
  it.each([
    [undefined, 0, 0],
    [{ prompt_tokens: 12 }, 12, 12],
    [{ total_tokens: 15 }, 0, 15],
    [{ prompt_tokens: -1, total_tokens: 10 }, 0, 10],
    [{ prompt_tokens: 10, total_tokens: 3 }, 10, 3],
    [{ prompt_tokens: 1.5, total_tokens: 2 }, 0, 2],
  ])('keeps %j unknown while retaining observed tokens and identity', async (usage, promptTokens, totalTokens) => {
    const response = await complete(usage)
    expect(response.status).toBe(200)
    expect(mocks.logUsage).toHaveBeenCalledWith(expect.objectContaining({
      costMicroUsd: null, promptTokens, totalTokens, apiType: 'embeddings',
      byokCredentialId: 'credential-1', isByok: true, providerRequestId: 'upstream-evidence-1',
      userId: 'owner', workspaceId: 'workspace',
    }))
    expect(mocks.finalizeTokens).toHaveBeenCalledWith(expect.objectContaining({ outcome: { dispatched: true, kind: 'unknown' } }))
    expect(response.headers.get('x-generation-id')).toBe('generation-1')
    await expect(response.json()).resolves.toMatchObject({ usage: { cost: 0, cost_details: { estimated_upstream_cost_micro_usd: null } } })
  })

  it.each([0, 500])('retains reliable %s token usage as known cost', async (tokens) => {
    const response = await complete({ prompt_tokens: tokens, total_tokens: tokens })
    const amount = estimateModelCostMicroUsd({ model, promptTokens: tokens })
    expect(mocks.logUsage).toHaveBeenCalledWith(expect.objectContaining({ costMicroUsd: amount, promptTokens: tokens, totalTokens: tokens }))
    await expect(response.json()).resolves.toMatchObject({ usage: { cost: 0, cost_details: { estimated_upstream_cost_micro_usd: amount } } })
  })

  it('records an upstream failure with missing evidence as unknown, without inventing free usage', async () => {
    expect((await complete(undefined, 503)).status).toBe(503)
    expect(mocks.logUsage).toHaveBeenCalledWith(expect.objectContaining({ costMicroUsd: null, statusCode: 503 }))
  })
})
