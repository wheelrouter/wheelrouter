import { createServer } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  createResponsesStreamResponse,
  initializeResponsesResponse,
  type ResponsesStreamOutcome,
} from './responses-stream'
import { createOpenAIResponse } from './providers/openai.server'
import { executeProviderByokAttempts } from './provider-byok-attempts.server'

const encoder = new TextEncoder()
const event = (type: string, data: Record<string, unknown> = {}) =>
  `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`

describe('Responses streaming protocol', () => {
  afterEach(() => vi.unstubAllEnvs())
  it.each(['sync', 'async'])(
    'closes an opened provider stream when %s initialization fails',
    async (mode) => {
      let cancelled = false
      const abort = new AbortController()
      const upstream = new Response(
        new ReadableStream({
          cancel() {
            cancelled = true
          },
        }),
      )
      const failure = new Error('usage persistence unavailable')
      await expect(
        initializeResponsesResponse({
          upstream,
          abortUpstream: () => abort.abort(),
          initialize: () => {
            if (mode === 'sync') throw failure
            return Promise.reject(failure)
          },
        }),
      ).rejects.toBe(failure)
      expect(abort.signal.aborted).toBe(true)
      expect(cancelled).toBe(true)
    },
  )
  it('accepts a large network chunk made up of individually small SSE frames', async () => {
    const wire =
      event('response.output_text.delta', { delta: 'a'.repeat(1024) }).repeat(
        1100,
      ) +
      event('response.completed', {
        response: {
          id: 'resp_many',
          status: 'completed',
          usage: { input_tokens: 3, output_tokens: 4, total_tokens: 7 },
        },
      })
    expect(encoder.encode(wire).byteLength).toBeGreaterThan(1_048_576)
    const outcomes: ResponsesStreamOutcome[] = []
    const response = createResponsesStreamResponse(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(wire))
            controller.close()
          },
        }),
      ),
      {
        generationId: 'gen_many',
        modelId: 'openai/fixture',
        onOutcome: async (outcome) => {
          outcomes.push(outcome)
        },
      },
    )
    const body = await response.text()
    expect(body.match(/event: response.output_text.delta/g)).toHaveLength(1100)
    expect(body).toContain('response.completed')
    expect(outcomes).toEqual([
      {
        status: 'completed',
        usage: {
          promptTokens: 3,
          completionTokens: 4,
          totalTokens: 7,
          cachedTokens: 0,
        },
      },
    ])
  })
  it.each([true, false])(
    'rejects an oversized single frame (terminated: %s)',
    async (terminated) => {
      const wire = event('response.output_text.delta', {
        delta: '字'.repeat(400_000),
      })
      const response = createResponsesStreamResponse(
        new Response(terminated ? wire : wire.trimEnd()),
        {
          generationId: 'gen_large',
          modelId: 'openai/fixture',
          onOutcome: async () => {},
        },
      )
      const body = await response.text()
      expect(body).toContain('stream_interrupted')
      expect(body.includes('response.output_text.delta')).toBe(false)
    },
  )
  it('delivers native events before upstream completion and records only terminal provider usage', async () => {
    let upstream!: ReadableStreamDefaultController<Uint8Array>
    const outcomes: ResponsesStreamOutcome[] = []
    const response = createResponsesStreamResponse(
      new Response(
        new ReadableStream({
          start(controller) {
            upstream = controller
          },
        }),
        { headers: { 'content-type': 'text/event-stream' } },
      ),
      {
        generationId: 'gen_fixture',
        modelId: 'openai/fixture',
        onOutcome: async (outcome) => {
          outcomes.push(outcome)
        },
      },
    )
    const reader = response.body!.getReader()
    upstream.enqueue(
      encoder.encode(
        event('response.created', {
          sequence_number: 0,
          response: {
            id: 'resp_fixture',
            model: 'fixture',
            status: 'in_progress',
          },
        }),
      ),
    )
    const first = new TextDecoder().decode((await reader.read()).value)
    expect(first).toContain('response.created')
    expect(first).toContain('"id":"resp_fixture"')
    expect(first).toContain('"gateway_generation_id":"gen_fixture"')
    expect(outcomes).toEqual([])
    upstream.enqueue(
      encoder.encode(
        event('response.output_text.delta', {
          sequence_number: 1,
          delta: 'Hello',
        }),
      ),
    )
    upstream.enqueue(
      encoder.encode(
        event('response.completed', {
          sequence_number: 2,
          response: {
            id: 'resp_fixture',
            status: 'completed',
            usage: { input_tokens: 10, output_tokens: 2, total_tokens: 12 },
          },
        }),
      ),
    )
    upstream.close()
    let remainder = ''
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      remainder += new TextDecoder().decode(chunk.value)
    }
    expect(remainder).toContain('"delta":"Hello"')
    expect(remainder).toContain('response.completed')
    expect(outcomes).toEqual([
      {
        status: 'completed',
        usage: {
          promptTokens: 10,
          completionTokens: 2,
          totalTokens: 12,
          cachedTokens: 0,
        },
      },
    ])
  })

  it('uses the real provider attempt path with stream:true, and aborts upstream on client cancellation', async () => {
    let requestBody: unknown
    let providerClosed!: () => void
    const closed = new Promise<void>((resolve) => {
      providerClosed = resolve
    })
    const server = createServer(async (request, response) => {
      let body = ''
      for await (const chunk of request) body += chunk.toString()
      requestBody = { url: request.url, body: JSON.parse(body) }
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      response.write(
        event('response.created', {
          response: { id: 'resp_http', status: 'in_progress' },
        }),
      )
      response.on('close', providerClosed)
      // Deliberately never finish: buffering the provider body would hang this test.
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string')
      throw new Error('Missing fixture address')
    vi.stubEnv('OPENAI_BASE_URL', `http://127.0.0.1:${address.port}/v1`)
    const abort = new AbortController()
    const outcomes: ResponsesStreamOutcome[] = []
    try {
      const result = await executeProviderByokAttempts({
        credentials: [],
        signal: abort.signal,
        execute: () =>
          createOpenAIResponse(
            { model: 'fixture', input: 'Hello', stream: true },
            { apiKeyOverride: 'fixture-only', signal: abort.signal },
          ),
      })
      const stream = createResponsesStreamResponse(result.response, {
        generationId: 'gen_http',
        modelId: 'openai/fixture',
        abortUpstream: () => abort.abort(),
        onOutcome: async (outcome) => {
          outcomes.push(outcome)
        },
      })
      const reader = stream.body!.getReader()
      expect(new TextDecoder().decode((await reader.read()).value)).toContain(
        'response.created',
      )
      expect(requestBody).toEqual({
        url: '/v1/responses',
        body: { model: 'fixture', input: 'Hello', stream: true },
      })
      await reader.cancel()
      await closed
      expect(abort.signal.aborted).toBe(true)
      expect(outcomes).toEqual([
        { status: 'cancelled', usage: null, errorMessage: 'client_cancelled' },
      ])
    } finally {
      abort.abort()
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it.each([
    [
      'response.completed',
      'completed',
      { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
      { promptTokens: 0, completionTokens: 0, totalTokens: 0, cachedTokens: 0 },
    ],
    [
      'response.incomplete',
      'incomplete',
      {
        input_tokens: 10,
        output_tokens: 5,
        total_tokens: 15,
        input_tokens_details: { cached_tokens: 3 },
      },
      {
        promptTokens: 10,
        completionTokens: 5,
        totalTokens: 15,
        cachedTokens: 3,
      },
    ],
    ['response.completed', 'completed', null, null],
    [
      'response.completed',
      'completed',
      { input_tokens: 10, output_tokens: 2, total_tokens: 999 },
      null,
    ],
    [
      'response.completed',
      'completed',
      { input_tokens: -1, output_tokens: 2, total_tokens: 1 },
      null,
    ],
  ])(
    'keeps measured zero distinct from unknown usage: %s / %j',
    async (type, status, usage, measured) => {
      const outcomes: ResponsesStreamOutcome[] = []
      const response = createResponsesStreamResponse(
        new Response(
          event(type, { response: { id: 'resp_fixture', status, usage } }),
        ),
        {
          generationId: 'gen_fixture',
          modelId: 'openai/fixture',
          onOutcome: async (outcome) => {
            outcomes.push(outcome)
          },
        },
      )
      await response.text()
      expect(outcomes).toEqual([{ status, usage: measured }])
    },
  )

  it.each(['response.failed', 'error'])(
    'sanitizes an upstream %s without inventing usage',
    async (type) => {
      const outcomes: ResponsesStreamOutcome[] = []
      const response = createResponsesStreamResponse(
        new Response(
          event(type, {
            code: 'private_code',
            message: 'secret-key',
            error: { message: 'secret-key' },
            response: {
              id: 'resp_failed',
              status: 'failed',
              error: { code: 'private_code', message: 'secret-key' },
            },
          }),
        ),
        {
          generationId: 'gen_failed',
          modelId: 'openai/fixture',
          onOutcome: async (outcome) => {
            outcomes.push(outcome)
          },
        },
      )
      const body = await response.text()
      expect(body).not.toContain('secret-key')
      expect(body).not.toContain('private_code')
      expect(body).toContain(type)
      expect(outcomes).toEqual([
        {
          status: 'failed',
          usage: null,
          errorMessage: 'provider_stream_failed',
        },
      ])
    },
  )

  it.each([
    '',
    event('response.output_text.delta', { delta: 'partial' }),
    'data: {broken}\n\n',
  ])(
    'emits a safe terminal error for incomplete or malformed streams',
    async (wire) => {
      const outcomes: ResponsesStreamOutcome[] = []
      const response = createResponsesStreamResponse(new Response(wire), {
        generationId: 'gen_partial',
        modelId: 'openai/fixture',
        onOutcome: async (outcome) => {
          outcomes.push(outcome)
        },
      })
      const body = await response.text()
      expect(body).toContain('event: error')
      expect(body).not.toContain('response.completed')
      expect(outcomes).toEqual([
        {
          status: 'interrupted',
          usage: null,
          errorMessage: 'stream_interrupted',
        },
      ])
    },
  )

  it('preserves UTF-8 text and tool argument events across split CRLF frames', async () => {
    const wire =
      event('response.function_call_arguments.delta', {
        delta: '{"城市":"北京"}',
      }) +
      event('response.completed', {
        response: {
          id: 'resp_tool',
          status: 'completed',
          usage: { input_tokens: 2, output_tokens: 3, total_tokens: 5 },
        },
      })
    const bytes = encoder.encode(wire.replaceAll('\n', '\r\n'))
    const upstream = new Response(
      new ReadableStream({
        start(controller) {
          for (const byte of bytes) controller.enqueue(new Uint8Array([byte]))
          controller.close()
        },
      }),
    )
    const response = createResponsesStreamResponse(upstream, {
      generationId: 'gen_tool',
      modelId: 'openai/fixture',
      onOutcome: async () => {},
    })
    expect(await response.text()).toContain('北京')
  })

  it('stops a pending read when the request signal is aborted', async () => {
    const abort = new AbortController()
    let cancelled = false
    const outcomes: ResponsesStreamOutcome[] = []
    const response = createResponsesStreamResponse(
      new Response(
        new ReadableStream({
          cancel() {
            cancelled = true
          },
        }),
      ),
      {
        signal: abort.signal,
        generationId: 'gen_abort',
        modelId: 'openai/fixture',
        onOutcome: async (outcome) => {
          outcomes.push(outcome)
        },
      },
    )
    const text = response.text()
    abort.abort()
    expect(await text).toBe('')
    expect(cancelled).toBe(true)
    expect(outcomes).toEqual([
      { status: 'cancelled', usage: null, errorMessage: 'client_cancelled' },
    ])
  })
  it('does not emit a successful completion when accounting fails', async () => {
    const response = createResponsesStreamResponse(
      new Response(
        event('response.completed', {
          response: {
            id: 'resp_fixture',
            status: 'completed',
            usage: { input_tokens: 2, output_tokens: 3, total_tokens: 5 },
          },
        }),
      ),
      {
        generationId: 'gen_fixture',
        modelId: 'openai/fixture',
        onOutcome: async () => {
          throw new Error('private database detail')
        },
      },
    )
    const body = await response.text()
    expect(body).toContain('gateway_accounting_unavailable')
    expect(body).not.toContain('response.completed')
    expect(body).not.toContain('private database detail')
  })
  it.each([{}, { response: { id: 'resp_fixture', status: 'in_progress' } }])(
    'rejects a malformed completion envelope',
    async (payload) => {
      const outcomes: ResponsesStreamOutcome[] = []
      const response = createResponsesStreamResponse(
        new Response(event('response.completed', payload)),
        {
          generationId: 'gen_fixture',
          modelId: 'openai/fixture',
          onOutcome: async (outcome) => {
            outcomes.push(outcome)
          },
        },
      )
      expect(await response.text()).not.toContain('response.completed')
      expect(outcomes).toEqual([
        {
          status: 'interrupted',
          usage: null,
          errorMessage: 'stream_interrupted',
        },
      ])
    },
  )
})
