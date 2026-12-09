import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  executeChatCompletionRoute: vi.fn(),
  getProviderOperationalSignals: vi.fn(),
}))

vi.mock('#/lib/provider-adapters/chat-completions.server', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('#/lib/provider-adapters/chat-completions.server')
  >()

  return {
    ...actual,
    executeChatCompletionRoute: mocks.executeChatCompletionRoute,
  }
})

vi.mock('#/lib/ai/providers.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#/lib/ai/providers.ts')>()

  return {
    ...actual,
    gatewayProviders: actual.gatewayProviders.map((provider) =>
      provider.id === 'xai'
        ? {
            ...provider,
            features: { ...provider.features, streaming: false },
          }
        : provider,
    ),
  }
})

vi.mock('#/lib/usage.server', () => ({
  getProviderOperationalSignals: mocks.getProviderOperationalSignals,
}))

import { gatewayModels, type GatewayModel } from '#/lib/ai/models'
import { createChatCompletionForModel } from '#/lib/ai/providers/index.server'

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('AI_GATEWAY_FALLBACKS_JSON', '')
  mocks.getProviderOperationalSignals.mockResolvedValue({})
  mocks.executeChatCompletionRoute.mockResolvedValue(
    Response.json({ choices: [{ message: { content: 'ok', role: 'assistant' } }] }),
  )
})

afterEach(() => vi.unstubAllEnvs())

describe('provider capability routing at the chat adapter boundary', () => {
  it('filters a provider without tools before dispatching to a capable fallback', async () => {
    const model = modelWithFallback(
      'xai/grok-4.3',
      'openai',
      'gpt-4.1-mini',
    )

    const response = await createChatCompletionForModel(model, {
      messages: [{ content: 'Find the account', role: 'user' }],
      model: model.id,
      tool_choice: 'auto',
      tools: [{
        function: {
          name: 'lookup_account',
          parameters: { properties: {}, type: 'object' },
        },
        type: 'function',
      }],
    })

    expect(response.status).toBe(200)
    expect(mocks.executeChatCompletionRoute).toHaveBeenCalledTimes(1)
    expect(mocks.executeChatCompletionRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        route: { provider: 'openai', upstreamModel: 'gpt-4.1-mini' },
      }),
    )
    expect(response.headers.get('x-gateway-route-trace')).toBe(
      'openai:gpt-4.1-mini',
    )
    expect(readFilteredRoutes(response)).toContainEqual(
      expect.objectContaining({
        provider: 'xai',
        reasons: expect.arrayContaining(['provider_capability_missing']),
      }),
    )
  })

  it('filters a provider without structured outputs before adapter dispatch', async () => {
    const model = modelWithFallback(
      'anthropic/claude-sonnet-5',
      'openai',
      'gpt-4.1-mini',
    )

    const response = await createChatCompletionForModel(model, {
      messages: [{ content: 'Return JSON', role: 'user' }],
      model: model.id,
      provider: { require_parameters: true },
      response_format: { type: 'json_object' },
    })

    expect(response.status).toBe(200)
    expect(mocks.executeChatCompletionRoute).toHaveBeenCalledTimes(1)
    expect(mocks.executeChatCompletionRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        route: { provider: 'openai', upstreamModel: 'gpt-4.1-mini' },
      }),
    )
    expect(readFilteredRoutes(response)).toContainEqual(
      expect.objectContaining({
        provider: 'anthropic',
        reasons: expect.arrayContaining(['provider_capability_missing']),
      }),
    )
  })

  it('filters a locally certified non-streaming provider before adapter dispatch', async () => {
    const model = modelWithFallback(
      'xai/grok-4.3',
      'openai',
      'gpt-4.1-mini',
    )

    const response = await createChatCompletionForModel(model, {
      messages: [{ content: 'Stream this', role: 'user' }],
      model: model.id,
      provider: { order: ['xai', 'openai'] },
      stream: true,
    })

    expect(response.status).toBe(200)
    expect(mocks.executeChatCompletionRoute).toHaveBeenCalledTimes(1)
    expect(mocks.executeChatCompletionRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({ stream: true }),
        route: { provider: 'openai', upstreamModel: 'gpt-4.1-mini' },
      }),
    )
    expect(readFilteredRoutes(response)).toContainEqual(
      expect.objectContaining({
        provider: 'xai',
        reasons: expect.arrayContaining(['provider_capability_missing']),
      }),
    )
  })
})

function modelWithFallback(
  modelId: string,
  fallbackProvider: 'openai',
  fallbackModel: string,
): GatewayModel {
  const model = gatewayModels.find((candidate) => candidate.id === modelId)
  if (!model) throw new Error(`Missing fixture model ${modelId}`)

  return {
    ...model,
    fallbacks: [{ provider: fallbackProvider, upstreamModel: fallbackModel }],
  }
}

function readFilteredRoutes(response: Response) {
  return JSON.parse(response.headers.get('x-gateway-filtered-routes') ?? '[]') as Array<{
    model: string
    provider: string
    reasons: Array<string>
  }>
}
