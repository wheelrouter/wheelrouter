import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }))

vi.mock('undici', () => ({
  fetch: mocks.fetch,
  ProxyAgent: class ProxyAgent {},
}))

import {
  createOpenAICompatibleChatCompletion,
  createOpenAIEmbedding,
  createOpenAIResponse,
  normalizeOpenAICompatibleUpstreamResponse,
} from '#/lib/ai/providers/openai.server'

import { executeProviderByokAttempts } from '#/lib/ai/provider-byok-attempts.server'

afterEach(() => vi.unstubAllEnvs())

beforeEach(() => {
  mocks.fetch.mockReset()
})

describe('OpenAI-compatible request cancellation', () => {
  it('aborts before headers and never retries the provider request', async () => {
    mocks.fetch.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          if (init.signal?.aborted) {
            reject(init.signal.reason ?? new Error('aborted'))
            return
          }
          init.signal?.addEventListener(
            'abort',
            () => reject(init.signal?.reason ?? new Error('aborted')),
            { once: true },
          )
        }),
    )
    const abortController = new AbortController()
    const pending = createOpenAICompatibleChatCompletion({
      apiKeyEnv: 'TEST_API_KEY',
      apiKeyOverride: 'fixture-key',
      baseUrl: 'https://provider.test/v1',
      body: { messages: [], model: 'fixture', stream: true },
      providerName: 'Fixture',
      signal: abortController.signal,
    })

    abortController.abort('client disconnected before headers')
    const response = await pending

    expect(response.status).toBe(499)
    expect(mocks.fetch).toHaveBeenCalledTimes(1)
    const requestInit = mocks.fetch.mock.calls[0]?.[1] as RequestInit
    expect(requestInit.signal).toBe(abortController.signal)
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'request_cancelled' },
    })
  })
})

describe('OpenAI-compatible tool-calling adapter certification', () => {
  it('round-trips tool controls, follow-up messages, and the provider tool-call response', async () => {
    const tools = [
      {
        function: {
          description: 'Look up a city forecast',
          name: 'get_weather',
          parameters: {
            properties: { city: { type: 'string' } },
            required: ['city'],
            type: 'object',
          },
        },
        type: 'function',
      },
    ]
    const messages = [
      { content: 'What is the weather in Paris?', role: 'user' },
      {
        content: null,
        role: 'assistant',
        tool_calls: [
          {
            function: { arguments: '{"city":"Paris"}', name: 'get_weather' },
            id: 'call_previous',
            type: 'function',
          },
        ],
      },
      { content: '{"temperature":18}', role: 'tool', tool_call_id: 'call_previous' },
    ]
    const providerBody = {
      choices: [
        {
          finish_reason: 'tool_calls',
          index: 0,
          message: {
            content: null,
            role: 'assistant',
            tool_calls: [
              {
                function: { arguments: '{"city":"London"}', name: 'get_weather' },
                id: 'call_next',
                type: 'function',
              },
            ],
          },
        },
      ],
      id: 'chatcmpl_tools',
      model: 'fixture-model',
      object: 'chat.completion',
    }
    mocks.fetch.mockResolvedValue(Response.json(providerBody))

    const response = await createOpenAICompatibleChatCompletion({
      apiKeyEnv: 'FIXTURE_API_KEY',
      apiKeyOverride: 'fixture-key',
      baseUrl: 'https://provider.test/v1',
      body: {
        messages,
        model: 'fixture-model',
        parallel_tool_calls: false,
        tool_choice: { function: { name: 'get_weather' }, type: 'function' },
        tools,
      },
      providerName: 'Fixture',
    })

    expect(mocks.fetch).toHaveBeenCalledTimes(1)
    const request = mocks.fetch.mock.calls[0]?.[1] as RequestInit
    expect(JSON.parse(String(request.body))).toEqual({
      messages,
      model: 'fixture-model',
      parallel_tool_calls: false,
      tool_choice: { function: { name: 'get_weather' }, type: 'function' },
      tools,
    })
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual(providerBody)
  })

  it('preserves streaming tool-call deltas and the unbuffered SSE boundary', async () => {
    const upstreamWire = [
      'data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"call_stream","type":"function","function":{"name":"get_weather","arguments":"{\\"city\\":"}}]},"finish_reason":null}]}',
      '',
      'data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"Paris\\"}"}}]},"finish_reason":"tool_calls"}]}',
      '',
      'data: [DONE]',
      '',
    ].join('\n')
    const upstream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(upstreamWire))
        controller.close()
      },
    })
    mocks.fetch.mockResolvedValue(new Response(upstream, {
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'x-request-id': 'req_tool_stream',
      },
    }))
    const body = {
      messages: [{ content: 'Weather in Paris?', role: 'user' }],
      model: 'fixture-model',
      parallel_tool_calls: true,
      stream: true,
      tool_choice: 'auto',
      tools: [{
        function: {
          name: 'get_weather',
          parameters: { properties: { city: { type: 'string' } }, type: 'object' },
        },
        type: 'function',
      }],
    }

    const response = await createOpenAICompatibleChatCompletion({
      apiKeyEnv: 'FIXTURE_API_KEY',
      apiKeyOverride: 'fixture-key',
      baseUrl: 'https://provider.test/v1',
      body,
      providerName: 'Fixture',
    })

    expect(mocks.fetch).toHaveBeenCalledTimes(1)
    const request = mocks.fetch.mock.calls[0]?.[1] as RequestInit
    expect(JSON.parse(String(request.body))).toEqual(body)
    expect(response.headers.get('content-type')).toContain('text/event-stream')
    expect(response.headers.get('x-gateway-streaming')).toBe('true')
    expect(response.headers.get('x-request-id')).toBe('req_tool_stream')
    await expect(response.text()).resolves.toBe(upstreamWire)
  })
})

describe('OpenAI-compatible provider response normalization', () => {
  it('preserves successful provider responses and request ids', async () => {
    const response = await normalizeOpenAICompatibleUpstreamResponse({
      attempts: 1,
      providerName: 'OpenAI',
      upstream: Response.json(
        {
          choices: [],
          id: 'chatcmpl_test',
          object: 'chat.completion',
        },
        {
          headers: {
            'x-request-id': 'req_success',
          },
        },
      ),
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('x-provider-attempts')).toBe('1')
    expect(response.headers.get('x-request-id')).toBe('req_success')
    await expect(response.json()).resolves.toMatchObject({
      id: 'chatcmpl_test',
    })
  })

  it('marks SSE responses as unbuffered without reading the stream body', async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: {"delta":"hi"}\n\n'))
        controller.close()
      },
    })

    const response = await normalizeOpenAICompatibleUpstreamResponse({
      attempts: 1,
      providerName: 'OpenAI',
      upstream: new Response(stream, {
        headers: {
          'content-type': 'text/event-stream; charset=utf-8',
          'x-request-id': 'req_stream',
        },
      }),
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/event-stream')
    expect(response.headers.get('cache-control')).toBe('no-cache, no-transform')
    expect(response.headers.get('connection')).toBe('keep-alive')
    expect(response.headers.get('x-accel-buffering')).toBe('no')
    expect(response.headers.get('x-gateway-streaming')).toBe('true')
    expect(response.headers.get('x-provider-attempts')).toBe('1')
    expect(response.headers.get('x-request-id')).toBe('req_stream')
    await expect(response.text()).resolves.toContain('"delta":"hi"')
  })

  it('normalizes upstream errors into OpenAI-compatible envelopes', async () => {
    const response = await normalizeOpenAICompatibleUpstreamResponse({
      attempts: 2,
      providerName: 'DeepSeek',
      upstream: Response.json(
        {
          error: {
            code: 'context_length_exceeded',
            message: 'The input is too long.',
            param: 'messages',
            type: 'invalid_request_error',
          },
        },
        {
          headers: {
            'retry-after': '60',
            'x-request-id': 'req_failed',
          },
          status: 400,
        },
      ),
    })

    expect(response.status).toBe(400)
    expect(response.headers.get('x-provider-attempts')).toBe('2')
    expect(response.headers.get('x-provider-error-type')).toBe(
      'context_length_exceeded',
    )
    expect(response.headers.get('x-provider-code')).toBe(
      'context_length_exceeded',
    )
    expect(response.headers.get('retry-after')).toBe('60')
    expect(response.headers.get('x-request-id')).toBe('req_failed')
    expect(response.headers.get('x-upstream-provider')).toBe('DeepSeek')
    expect(response.headers.get('x-upstream-status')).toBe('400')
    await expect(response.json()).resolves.toEqual({
      error: {
        code: 'context_length_exceeded',
        message: 'The input is too long.',
        metadata: {
          error_type: 'context_length_exceeded',
          provider_code: 'context_length_exceeded',
          retryable: false,
        },
        param: 'messages',
        type: 'invalid_request_error',
      },
    })
  })

  it('retains Google FAILED_PRECONDITION as an actionable provider code', async () => {
    const response = await normalizeOpenAICompatibleUpstreamResponse({
      attempts: 1,
      providerName: 'Google AI Studio',
      upstream: Response.json(
        {
          error: {
            code: 400,
            message: 'Free tier is not available in your country.',
            status: 'FAILED_PRECONDITION',
          },
        },
        { status: 400 },
      ),
    })

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({
      error: {
        code: 'upstream_error',
        message: 'Free tier is not available in your country.',
        metadata: {
          error_type: 'invalid_request',
          provider_code: 'FAILED_PRECONDITION',
          retryable: false,
        },
        param: null,
        type: 'invalid_request_error',
      },
    })
  })

  it('normalizes Google RESOURCE_EXHAUSTED and preserves Retry-After', async () => {
    const response = await normalizeOpenAICompatibleUpstreamResponse({
      attempts: 2,
      providerName: 'Google AI Studio',
      upstream: Response.json(
        {
          error: {
            code: 429,
            message: 'Quota exceeded. Retry later.',
            status: 'RESOURCE_EXHAUSTED',
          },
        },
        {
          headers: { 'retry-after': '30' },
          status: 429,
        },
      ),
    })

    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('30')
    expect(response.headers.get('x-provider-error-type')).toBe(
      'rate_limit_exceeded',
    )
    expect(response.headers.get('x-provider-code')).toBe('RESOURCE_EXHAUSTED')
    await expect(response.json()).resolves.toEqual({
      error: {
        code: 'upstream_error',
        message: 'Quota exceeded. Retry later.',
        metadata: {
          error_type: 'rate_limit_exceeded',
          provider_code: 'RESOURCE_EXHAUSTED',
          retryable: true,
        },
        param: null,
        type: 'rate_limit_error',
      },
    })
  })

  it('masks provider details on HTTP 500 while retaining the stable error type', async () => {
    const response = await normalizeOpenAICompatibleUpstreamResponse({
      attempts: 2,
      providerName: 'Google AI Studio',
      upstream: Response.json(
        {
          error: {
            code: 500,
            message:
              'Internal provider detail with AIza0123456789abcdefghijkl.',
            status: 'INTERNAL',
          },
        },
        { status: 500 },
      ),
    })

    await expect(response.json()).resolves.toEqual({
      error: {
        code: 'upstream_error',
        message: 'Upstream provider request failed.',
        metadata: {
          error_type: 'server',
          retryable: true,
        },
        param: null,
        type: 'api_error',
      },
    })
    expect(response.headers.get('x-provider-error-type')).toBe('server')
    expect(response.headers.get('x-provider-code')).toBeNull()
  })

  it.each([
    ['numeric', 400],
    ['array', ['FAILED_PRECONDITION']],
    ['empty', ''],
  ])(
    'safely falls back for %s Google error.code values',
    async (_label, code) => {
      const response = await normalizeOpenAICompatibleUpstreamResponse({
        attempts: 1,
        providerName: 'Google AI Studio',
        upstream: Response.json(
          {
            error: {
              code,
              message: 'The request could not be processed.',
            },
          },
          { status: 400 },
        ),
      })

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
        error: {
          code: 'upstream_error',
          message: 'The request could not be processed.',
          metadata: {
            error_type: 'invalid_request',
            retryable: false,
          },
          param: null,
          type: 'invalid_request_error',
        },
      })
    },
  )

  it('wraps plain-text provider errors without leaking a custom envelope shape', async () => {
    const response = await normalizeOpenAICompatibleUpstreamResponse({
      attempts: 1,
      providerName: 'Groq',
      upstream: new Response('provider unavailable', {
        status: 503,
        statusText: 'Service Unavailable',
      }),
    })

    expect(response.status).toBe(503)
    await expect(response.json()).resolves.toEqual({
      error: {
        code: 'upstream_error',
        message: 'provider unavailable',
        metadata: {
          error_type: 'provider_overloaded',
          retryable: true,
        },
        param: null,
        type: 'api_error',
      },
    })
  })
})


describe('one dispatch per accountable provider attempt', () => {
  const surfaces = [
    ['chat', (body: Record<string, unknown>) => createOpenAICompatibleChatCompletion({
      apiKeyEnv: 'TEST_API_KEY', apiKeyOverride: 'fixture-key',
      baseUrl: 'https://provider.test/v1', providerName: 'Fixture', body,
    })],
    ['embeddings', (body: Record<string, unknown>) => createOpenAIEmbedding(body, { apiKeyOverride: 'fixture-key' })],
    ['responses', (body: Record<string, unknown>) => createOpenAIResponse(body, { apiKeyOverride: 'fixture-key' })],
  ] as const

  it.each(surfaces)('%s cannot retry a failed dispatch below the authorization boundary', async (_surface, execute) => {
    vi.stubEnv('OPENAI_MAX_ATTEMPTS', '3')
    mocks.fetch.mockResolvedValueOnce(Response.json({ error: { message: 'busy' } }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ id: 'hidden-second-dispatch' }))
    const beforeAttempt = vi.fn(async () => {})
    const result = await executeProviderByokAttempts({ credentials: [], beforeAttempt,
      execute: () => execute({ model: 'fixture' }),
    })
    expect(mocks.fetch).toHaveBeenCalledTimes(1)
    expect(beforeAttempt).toHaveBeenCalledTimes(1)
    expect(result.attempts).toMatchObject([{ status: 503, providerAttempts: 1 }])
    expect(result.response.status).toBe(503)
  })

  it('returns an unknown transport failure without hiding it behind a second dispatch', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.fetch.mockRejectedValueOnce(new Error('connection lost after request write'))
      .mockResolvedValueOnce(Response.json({ id: 'must-not-dispatch' }))
    try {
      const result = await executeProviderByokAttempts({ credentials: [],
        execute: () => surfaces[0][1]({ model: 'fixture' }),
      })
      expect(mocks.fetch).toHaveBeenCalledTimes(1)
      expect(result.response.status).toBe(502)
      expect(result.attempts).toMatchObject([{ status: 502, providerAttempts: 1, errorType: 'provider_unavailable' }])
    } finally {
      log.mockRestore()
    }
  })

  it('runs authorization again before a fallback and preserves the first failure', async () => {
    mocks.fetch.mockResolvedValueOnce(Response.json({ error: { message: 'busy' } }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ id: 'fallback' }))
    const beforeAttempt = vi.fn(async () => {})
    const result = await executeProviderByokAttempts({
      credentials: [{ id: 'byok', apiKey: 'fixture-key', isFallback: false, label: 'test', sortOrder: 0 }],
      beforeAttempt, execute: () => surfaces[0][1]({ model: 'fixture' }),
    })
    expect(mocks.fetch).toHaveBeenCalledTimes(2)
    expect(beforeAttempt).toHaveBeenCalledTimes(2)
    expect(result.attempts).toMatchObject([{ status: 503, providerAttempts: 1 }, { status: 200, providerAttempts: 1 }])
  })

  it('blocks another dispatch when authorization is revoked after the first failure', async () => {
    mocks.fetch.mockResolvedValueOnce(Response.json({ error: { message: 'busy' } }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ id: 'must-not-dispatch' }))
    const beforeAttempt = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('revoked'))
    await expect(executeProviderByokAttempts({
      credentials: [{ id: 'byok', apiKey: 'fixture-key', isFallback: false, label: 'test', sortOrder: 0 }],
      beforeAttempt, execute: () => surfaces[0][1]({ model: 'fixture' }),
    })).rejects.toThrow('revoked')
    expect(mocks.fetch).toHaveBeenCalledTimes(1)
  })
})

describe('upstream response ownership across awaited accounting', () => {
  it('preserves an unread body when the fetch response finalizer runs', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    const response = await normalizeOpenAICompatibleUpstreamResponse({
      attempts: 1, providerName: 'Fixture',
      upstream: new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
    })
    // Undici cancels an unlocked, unread body when its fetch Response is collected.
    // Accounting awaits can outlive that Response after the adapter rewraps it.
    if (!body.locked) await body.cancel('Response object has been garbage collected')
    await expect(response.text()).resolves.toBe('data: [DONE]\n\n')
  })

  it('propagates downstream cancellation to the original provider body', async () => {
    const cancel = vi.fn()
    const response = await normalizeOpenAICompatibleUpstreamResponse({
      attempts: 1, providerName: 'Fixture',
      upstream: new Response(new ReadableStream({ cancel })),
    })
    await response.body!.cancel('client disconnected')
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledWith('client disconnected'))
  })

  it('delivers the first chunk before the provider finishes and preserves stream errors', async () => {
    let source!: ReadableStreamDefaultController<Uint8Array>
    const response = await normalizeOpenAICompatibleUpstreamResponse({
      attempts: 1, providerName: 'Fixture',
      upstream: new Response(new ReadableStream<Uint8Array>({ start(controller) { source = controller } })),
    })
    const reader = response.body!.getReader()
    const first = reader.read()
    source.enqueue(new TextEncoder().encode('data: first\n\n'))
    expect(new TextDecoder().decode((await first).value)).toBe('data: first\n\n')
    const next = reader.read()
    source.error(new Error('provider disconnected'))
    await expect(next).rejects.toThrow('provider disconnected')
  })
})
