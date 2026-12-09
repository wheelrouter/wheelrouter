import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  dispatchManaged: vi.fn(),
  executeRoute: vi.fn(),
  findByok: vi.fn(),
  getDataPolicy: vi.fn(),
  getSignals: vi.fn(),
}))

vi.mock('#/lib/ai/providers/provider-channel-chat-dispatch.server', () => ({
  dispatchChatCompletionThroughProviderChannel: mocks.dispatchManaged,
}))
vi.mock('#/lib/provider-adapters/chat-completions.server', () => ({
  executeChatCompletionRoute: mocks.executeRoute,
}))
vi.mock('#/lib/byok.server', () => ({
  findByokCredentialsForRoute: mocks.findByok,
}))
vi.mock('#/lib/data-policy.server', () => ({
  getDataPolicyForUserId: mocks.getDataPolicy,
}))
vi.mock('#/lib/usage.server', () => ({
  getProviderOperationalSignals: mocks.getSignals,
}))

import { gatewayModels } from '#/lib/ai/models'
import { createChatCompletionForModel } from '#/lib/ai/providers/index.server'

describe('provider channel routing integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('AI_GATEWAY_FALLBACKS_JSON', '')
    vi.stubEnv('PROVIDER_CHANNEL_RUNTIME_ENABLED', 'true')
    mocks.findByok.mockResolvedValue([])
    mocks.getDataPolicy.mockResolvedValue({
      freeTrain: true,
      paidTrain: true,
      zdrNonFrontier: false,
    })
    mocks.getSignals.mockResolvedValue({})
  })

  afterEach(() => vi.unstubAllEnvs())

  it('uses one managed platform attempt and preserves billing and channel headers', async () => {
    const model = gatewayModels.find((candidate) => candidate.provider === 'openai')!
    const managed = Response.json(
      { error: { code: 'upstream_unavailable' } },
      {
        headers: {
          'x-gateway-billing-attempt-index': '3',
          'x-gateway-provider-channel-id': 'openai-primary',
        },
        status: 503,
      },
    )
    mocks.dispatchManaged.mockResolvedValue(managed)
    const beforeAttempt = vi.fn()

    const response = await createChatCompletionForModel(
      model,
      { messages: [{ content: 'hello', role: 'user' }], model: model.id },
      {
        beforeAttempt,
        requestSeed: 'gateway-request-1',
        userId: 'user-1',
      },
    )

    expect(mocks.dispatchManaged).toHaveBeenCalledWith(expect.objectContaining({
      beforeAttempt,
      model,
      requestSeed: 'gateway-request-1',
    }))
    expect(mocks.executeRoute).not.toHaveBeenCalled()
    expect(response.status).toBe(503)
    expect(response.headers.get('x-gateway-billing-attempt-index')).toBe('3')
    expect(response.headers.get('x-gateway-provider-channel-id')).toBe('openai-primary')
  })

  it('falls back to the existing adapter when no managed channel is selected', async () => {
    const model = gatewayModels.find((candidate) => candidate.provider === 'openai')!
    mocks.dispatchManaged.mockResolvedValue(null)
    mocks.executeRoute.mockResolvedValue(Response.json({ id: 'chatcmpl-env' }))

    const response = await createChatCompletionForModel(
      model,
      { messages: [{ content: 'hello', role: 'user' }], model: model.id },
      { userId: 'user-1' },
    )

    expect(response.status).toBe(200)
    expect(mocks.executeRoute).toHaveBeenCalledWith(expect.objectContaining({
      byokCredential: null,
    }))
  })
})
