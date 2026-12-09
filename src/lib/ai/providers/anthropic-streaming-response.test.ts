import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  cancel: vi.fn(),
  fetch: vi.fn(),
}))

vi.mock('undici', () => ({
  fetch: mocks.fetch,
  ProxyAgent: class ProxyAgent {},
}))

import { createAnthropicChatCompletion } from '#/lib/ai/providers/anthropic.server'

const encoder = new TextEncoder()

beforeEach(() => {
  mocks.cancel.mockReset()
  mocks.fetch.mockReset()
})

describe('Anthropic streaming response adapter', () => {
  it('aborts the provider fetch before response headers arrive', async () => {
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
    const pending = createAnthropicChatCompletion(
      {
        max_tokens: 64,
        messages: [{ content: 'hello', role: 'user' }],
        model: 'claude-sonnet',
        stream: true,
      },
      'anthropic/claude-sonnet',
      { apiKeyOverride: 'fixture-key', signal: abortController.signal },
    )

    abortController.abort('client disconnected before headers')
    const response = await pending

    expect(response.status).toBe(499)
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'request_cancelled' },
    })
    const requestInit = mocks.fetch.mock.calls[0]?.[1] as RequestInit
    expect(requestInit.signal?.aborted).toBe(true)
  })

  it('emits complete normalized usage and DONE after message_stop', async () => {
    mocks.fetch.mockResolvedValue(
      anthropicStreamResponse([
        {
          message: { usage: { input_tokens: 25 } },
          type: 'message_start',
        },
        {
          delta: { stop_reason: 'end_turn' },
          type: 'message_delta',
          usage: { output_tokens: 15 },
        },
        { type: 'message_stop' },
      ]),
    )

    const response = await createAnthropicChatCompletion(
      {
        max_tokens: 64,
        messages: [{ content: 'hello', role: 'user' }],
        model: 'claude-sonnet',
        stream: true,
      },
      'anthropic/claude-sonnet',
      { apiKeyOverride: 'fixture-key' },
    )
    const text = await response.text()

    expect(text).toContain('"prompt_tokens":25')
    expect(text).toContain('"completion_tokens":15')
    expect(text).toContain('"total_tokens":40')
    expect(text).toContain('data: [DONE]\n\n')
  })

  it('terminates with a unified error chunk and cancels upstream without DONE', async () => {
    mocks.fetch.mockResolvedValue(
      anthropicStreamResponse(
        [
          {
            message: { usage: { input_tokens: 25 } },
            type: 'message_start',
          },
          {
            error: { message: 'Overloaded', type: 'overloaded_error' },
            type: 'error',
          },
        ],
        false,
      ),
    )

    const response = await createAnthropicChatCompletion(
      {
        max_tokens: 64,
        messages: [{ content: 'hello', role: 'user' }],
        model: 'claude-sonnet',
        stream: true,
      },
      'anthropic/claude-sonnet',
      { apiKeyOverride: 'fixture-key' },
    )
    const text = await response.text()

    expect(text).toContain('"finish_reason":"error"')
    expect(text).toContain('"error_type":"provider_overloaded"')
    expect(text).not.toContain('data: [DONE]')
    expect(mocks.cancel).toHaveBeenCalledTimes(1)
  })

  it('turns an early EOF before message_stop into a terminal error without DONE', async () => {
    mocks.fetch.mockResolvedValue(
      anthropicStreamResponse([
        {
          message: { usage: { input_tokens: 25 } },
          type: 'message_start',
        },
      ]),
    )

    const response = await createAnthropicChatCompletion(
      {
        max_tokens: 64,
        messages: [{ content: 'hello', role: 'user' }],
        model: 'claude-sonnet',
        stream: true,
      },
      'anthropic/claude-sonnet',
      { apiKeyOverride: 'fixture-key' },
    )
    const text = await response.text()

    expect(text).toContain('"code":500')
    expect(text).toContain('"finish_reason":"error"')
    expect(text).toContain('"error_type":"server"')
    expect(text).toContain('"message":"Provider streaming request failed."')
    expect(text).not.toContain('data: [DONE]')
  })

  it('propagates client cancellation to the upstream reader and fetch signal', async () => {
    mocks.fetch.mockResolvedValue(anthropicStreamResponse([], false))

    const response = await createAnthropicChatCompletion(
      {
        max_tokens: 64,
        messages: [{ content: 'hello', role: 'user' }],
        model: 'claude-sonnet',
        stream: true,
      },
      'anthropic/claude-sonnet',
      { apiKeyOverride: 'fixture-key' },
    )
    const reader = response.body!.getReader()
    const first = await reader.read()
    const requestInit = mocks.fetch.mock.calls[0]?.[1] as RequestInit

    expect(new TextDecoder().decode(first.value)).toContain(
      '"role":"assistant"',
    )
    expect(requestInit.signal?.aborted).toBe(false)

    await reader.cancel('client disconnected')

    expect(requestInit.signal?.aborted).toBe(true)
    expect(mocks.cancel).toHaveBeenCalledTimes(1)
    expect(mocks.cancel).toHaveBeenCalledWith('client disconnected')
  })
})

function anthropicStreamResponse(
  events: Array<Record<string, unknown>>,
  close = true,
) {
  const body = new ReadableStream<Uint8Array>({
    cancel(reason) {
      mocks.cancel(reason)
    },
    start(controller) {
      controller.enqueue(
        encoder.encode(
          events
            .map(
              (event) =>
                `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`,
            )
            .join(''),
        ),
      )
      if (close) controller.close()
    },
  })
  return new Response(body, {
    headers: { 'content-type': 'text/event-stream' },
    status: 200,
  })
}
