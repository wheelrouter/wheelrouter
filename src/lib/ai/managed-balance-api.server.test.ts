import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ catalog: vi.fn(), forbiddenIo: vi.fn() }))
vi.mock('#/lib/openai-compatible', async original => ({
  ...await original<typeof import('#/lib/openai-compatible')>(),
  authenticateInferenceApiRequest: async () => actor(),
  authenticateOptionalApiRequest: async () => actor(),
  authenticateApiRequest: async () => actor(),
}))
vi.mock('#/lib/ai/runtime-model-catalog.server', () => ({
  findCallableGatewayModel: mocks.catalog,
  listCallableGatewayModels: mocks.catalog,
}))
vi.mock('#/db', () => ({ db: new Proxy({}, { get: () => mocks.forbiddenIo }), schema: {} }))
vi.mock('undici', () => ({ fetch: mocks.forbiddenIo, ProxyAgent: class {} }))

import { handleResponsesApiPost } from './responses-api.server'
import { handleModelListRequest, handleOpenRouterModelListRequest, handleUserModelListRequest } from './model-list.server'

function actor() {
  return { apiKeyId: 'key', apiKeyHash: 'hash', userId: 'user', workspaceId: 'workspace', allowedModels: [], includeByokUsageInLimits: true }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('SUB2API_MANAGED_ENABLED', 'true')
  vi.stubGlobal('fetch', mocks.forbiddenIo)
  mocks.forbiddenIo.mockImplementation(() => { throw new Error('Unexpected database or provider call') })
  mocks.catalog.mockRejectedValue(new Error('managed_core_insufficient_balance'))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  expect(mocks.forbiddenIo).not.toHaveBeenCalled()
})

describe('native balance rejection across SDK APIs', () => {
  it.each([
    ['OpenAI models', handleModelListRequest],
    ['OpenRouter models', handleOpenRouterModelListRequest],
    ['user models', handleUserModelListRequest],
  ] as const)('returns 402 for %s without querying usage or dispatching', async (_label, handle) => {
    const response = await handle(new Request('https://gateway.test/v1/models'))
    expect(response.status).toBe(402)
    expect(await response.json()).toMatchObject({ error: { code: 'insufficient_credits' } })
  })
  it('returns 402 for Responses before reservations or provider work', async () => {
    const response = await handleResponsesApiPost(new Request('https://gateway.test/v1/responses', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-5.6-sol', input: 'hello', max_output_tokens: 32 }),
    }))
    expect(response.status).toBe(402)
    expect(await response.json()).toMatchObject({ error: { code: 'insufficient_credits' } })
  })
})
