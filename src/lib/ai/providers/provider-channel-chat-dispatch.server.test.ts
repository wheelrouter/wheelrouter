import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  attachProviderChannelAttemptAccountingEvidence,
  consumeProviderChannelAttemptAccountingEvidence,
} from '#/lib/provider-channel-attempt-accounting.server'

const mocks = vi.hoisted(() => ({
  compose: vi.fn(),
  createComposer: vi.fn(),
  executeRoute: vi.fn(),
}))

vi.mock('#/lib/provider-channel-request-composer.server', () => ({
  createProviderChannelRequestComposer: mocks.createComposer,
}))
vi.mock('#/lib/provider-adapters/chat-completions.server', () => ({
  executeChatCompletionRoute: mocks.executeRoute,
}))

const { dispatchChatCompletionThroughProviderChannel } = await import(
  './provider-channel-chat-dispatch.server'
)

const model = {
  architecture: { inputModalities: ['text'], outputModalities: ['text'] },
  billingMode: 'platform',
  contextLength: 128_000,
  id: 'openai/gpt-5',
  name: 'GPT-5',
  pricing: { completion: 1, prompt: 1 },
  provider: 'openai',
} as never
const route = { provider: 'openai', upstreamModel: 'gpt-5' } as const

describe('provider channel Chat dispatch bridge', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.createComposer.mockReturnValue(mocks.compose)
  })

  it('defaults to one accountable route attempt without fallback authorization', async () => {
    const beforeAttempt = vi.fn().mockResolvedValue(7)
    const upstream = Response.json({ id: 'chatcmpl-managed' })
    mocks.executeRoute.mockResolvedValue(upstream)
    mocks.compose.mockImplementation(async (request) => {
      expect(request).toMatchObject({
        allowedProviders: ['openai'],
        maxAttempts: 1,
        model: 'openai/gpt-5',
        providerOrder: ['openai'],
        requestSeed: 'request-1',
        required: { json: true, stream: true, tools: true },
      })
      const dependencies = mocks.createComposer.mock.calls[0]?.[0]
      return dependencies.dispatchAttempt({
        apiKey: 'managed-secret',
        baseUrl: 'https://managed.example/v1',
        body: request.body,
        channelId: 'openai-primary',
        model: request.model,
        provider: 'openai',
        signal: request.signal,
      })
    })

    const response = await dispatchChatCompletionThroughProviderChannel({
      beforeAttempt,
      body: {
        messages: [{ content: 'hello', role: 'user' }],
        response_format: { type: 'json_schema' },
        stream: true,
        tools: [{ type: 'function' }],
      },
      model,
      requestSeed: 'request-1',
      route,
    })

    expect(beforeAttempt).toHaveBeenCalledWith({
      credential: null,
      model,
      providerChannelId: 'openai-primary',
      route,
    })
    expect(mocks.executeRoute).toHaveBeenCalledWith(expect.objectContaining({
      gatewayModelId: 'openai/gpt-5',
      managedProviderChannel: {
        apiKey: 'managed-secret',
        baseUrl: 'https://managed.example/v1',
      },
      route,
    }))
    expect(response?.headers.get('x-gateway-billing-attempt-index')).toBe('7')
    expect(response?.headers.get('x-gateway-provider-channel-id')).toBe('openai-primary')
  })

  it('allows two attempts only when the exact failed dispatch is authorized', async () => {
    const beforeAttempt = vi.fn()
      .mockResolvedValueOnce(7)
      .mockResolvedValueOnce(8)
    const upstreamFailure = Response.json({ error: 'busy' }, { status: 503 })
    attachProviderChannelAttemptAccountingEvidence(upstreamFailure, {
      channelId: 'openai-primary',
      completionTokens: 0,
      outcome: 'provider_rejected_before_inference',
      promptTokens: 0,
      totalTokens: 0,
      upstreamCostMicroUsd: 0,
    })
    const beforeFallback = vi.fn(async (authorization, response) =>
      consumeProviderChannelAttemptAccountingEvidence(
        response,
        authorization.channelId,
      ) !== null,
    )
    mocks.executeRoute
      .mockResolvedValueOnce(upstreamFailure)
      .mockResolvedValueOnce(Response.json({ id: 'chatcmpl-secondary' }))
    let firstDispatch: Response | undefined
    mocks.compose.mockImplementation(async (request) => {
      expect(request.maxAttempts).toBe(2)
      const dependencies = mocks.createComposer.mock.calls[0]?.[0]
      firstDispatch = await dependencies.dispatchAttempt({
        apiKey: 'primary-secret',
        baseUrl: 'https://primary.example/v1',
        body: request.body,
        channelId: 'openai-primary',
        model: request.model,
        provider: 'openai',
      })
      const authorized = await request.beforeFallback({
        attemptIndex: 0,
        channelId: 'openai-primary',
        provider: 'openai',
        status: 503,
      }, firstDispatch)
      expect(authorized).toBe(true)
      return dependencies.dispatchAttempt({
        apiKey: 'secondary-secret',
        baseUrl: 'https://secondary.example/v1',
        body: request.body,
        channelId: 'openai-secondary',
        model: request.model,
        provider: 'openai',
      })
    })

    const response = await dispatchChatCompletionThroughProviderChannel({
      beforeAttempt,
      beforeFallback,
      body: { messages: [] },
      model,
      route,
    })

    expect(beforeFallback).toHaveBeenCalledWith({
      attemptIndex: 0,
      billingAttemptIndex: 7,
      channelId: 'openai-primary',
      provider: 'openai',
      status: 503,
    }, firstDispatch)
    const authorization = beforeFallback.mock.calls[0]?.[0]
    expect(Object.isFrozen(authorization)).toBe(true)
    expect(authorization).not.toHaveProperty('apiKey')
    expect(authorization).not.toHaveProperty('baseUrl')
    expect(beforeFallback.mock.calls[0]?.[1]).toBe(firstDispatch)
    expect(mocks.executeRoute).toHaveBeenCalledTimes(2)
    expect(response?.headers.get('x-gateway-provider-channel-id')).toBe('openai-secondary')
    expect(response?.headers.get('x-gateway-billing-attempt-index')).toBe('8')
  })

  it('denies fallback when the caller denies the exact dispatch', async () => {
    const beforeFallback = vi.fn().mockResolvedValue(false)
    mocks.executeRoute.mockResolvedValue(
      Response.json({ error: 'busy' }, { status: 503 }),
    )
    mocks.compose.mockImplementation(async (request) => {
      const dependencies = mocks.createComposer.mock.calls[0]?.[0]
      const failed = await dependencies.dispatchAttempt({
        apiKey: 'managed-secret',
        baseUrl: 'https://managed.example/v1',
        body: request.body,
        channelId: 'openai-primary',
        model: request.model,
        provider: 'openai',
      })
      expect(await request.beforeFallback({
        attemptIndex: 0,
        channelId: 'openai-primary',
        provider: 'openai',
        status: 503,
      }, failed)).toBe(false)
      return failed
    })

    await dispatchChatCompletionThroughProviderChannel({
      beforeAttempt: vi.fn().mockResolvedValue(7),
      beforeFallback,
      body: { messages: [] },
      model,
      route,
    })

    expect(beforeFallback).toHaveBeenCalledOnce()
    expect(mocks.executeRoute).toHaveBeenCalledOnce()
  })

  it('fails closed when the failed dispatch has no billing attempt identity', async () => {
    const beforeFallback = vi.fn().mockResolvedValue(true)
    mocks.executeRoute.mockResolvedValue(
      Response.json({ error: 'busy' }, { status: 503 }),
    )
    mocks.compose.mockImplementation(async (request) => {
      const dependencies = mocks.createComposer.mock.calls[0]?.[0]
      const failed = await dependencies.dispatchAttempt({
        apiKey: 'managed-secret',
        baseUrl: 'https://managed.example/v1',
        body: request.body,
        channelId: 'openai-primary',
        model: request.model,
        provider: 'openai',
      })
      expect(await request.beforeFallback({
        attemptIndex: 0,
        channelId: 'openai-primary',
        provider: 'openai',
        status: 503,
      }, failed)).toBe(false)
      return failed
    })

    const response = await dispatchChatCompletionThroughProviderChannel({
      beforeAttempt: vi.fn().mockResolvedValue(undefined),
      beforeFallback,
      body: { messages: [] },
      model,
      route,
    })

    expect(beforeFallback).not.toHaveBeenCalled()
    expect(mocks.executeRoute).toHaveBeenCalledOnce()
    expect(response?.headers.has('x-gateway-billing-attempt-index')).toBe(false)
  })

  it('fails closed when fallback metadata does not match the exact dispatch', async () => {
    const beforeFallback = vi.fn().mockResolvedValue(true)
    mocks.executeRoute.mockResolvedValue(
      Response.json({ error: 'busy' }, { status: 503 }),
    )
    mocks.compose.mockImplementation(async (request) => {
      const dependencies = mocks.createComposer.mock.calls[0]?.[0]
      const failed = await dependencies.dispatchAttempt({
        apiKey: 'managed-secret',
        baseUrl: 'https://managed.example/v1',
        body: request.body,
        channelId: 'openai-primary',
        model: request.model,
        provider: 'openai',
      })
      expect(await request.beforeFallback({
        attemptIndex: 0,
        channelId: 'openai-secondary',
        provider: 'openai',
        status: 503,
      }, failed)).toBe(false)
      return failed
    })

    await dispatchChatCompletionThroughProviderChannel({
      beforeAttempt: vi.fn().mockResolvedValue(7),
      beforeFallback,
      body: { messages: [] },
      model,
      route,
    })

    expect(beforeFallback).not.toHaveBeenCalled()
  })

  it('preserves the null fallback when no configured channel is ready', async () => {
    mocks.compose.mockResolvedValue(null)

    await expect(dispatchChatCompletionThroughProviderChannel({
      body: { messages: [] },
      model,
      route,
    })).resolves.toBeNull()

    expect(mocks.executeRoute).not.toHaveBeenCalled()
  })

  it('rethrows the original billing or policy failure before provider dispatch', async () => {
    const original = new Error('reservation rejected')
    mocks.compose.mockImplementation(async (request) => {
      const dependencies = mocks.createComposer.mock.calls[0]?.[0]
      return dependencies.dispatchAttempt({
        apiKey: 'managed-secret',
        baseUrl: 'https://managed.example/v1',
        body: request.body,
        channelId: 'openai-primary',
        model: request.model,
        provider: 'openai',
      })
    })

    await expect(dispatchChatCompletionThroughProviderChannel({
      beforeAttempt: vi.fn().mockRejectedValue(original),
      body: { messages: [] },
      model,
      route,
    })).rejects.toBe(original)
    expect(mocks.executeRoute).not.toHaveBeenCalled()
  })
})
