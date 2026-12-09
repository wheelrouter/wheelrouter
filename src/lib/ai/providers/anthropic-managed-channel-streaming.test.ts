import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
}))

vi.mock('undici', () => ({
  fetch: mocks.fetch,
  ProxyAgent: class ProxyAgent {},
}))

import { createAnthropicChatCompletion } from '#/lib/ai/providers/anthropic.server'

const encoder = new TextEncoder()

beforeEach(() => {
  mocks.fetch.mockReset()
  vi.stubEnv('ANTHROPIC_API_KEY', 'environment-key-must-not-be-used')
  vi.stubEnv('ANTHROPIC_BASE_URL', 'https://environment.invalid')
  vi.stubEnv('HTTP_PROXY', '')
  vi.stubEnv('HTTPS_PROXY', '')
})

afterEach(() => vi.unstubAllEnvs())

describe('Anthropic managed channel streaming', () => {
  it('uses the managed api key and trailing-v1 base URL for the undici request', async () => {
    mocks.fetch.mockResolvedValue(anthropicStreamResponse())

    const response = await createAnthropicChatCompletion(
      {
        max_tokens: 64,
        messages: [{ content: 'hello', role: 'user' }],
        model: 'claude-sonnet',
        stream: true,
      },
      'anthropic/claude-sonnet',
      {
        apiKeyOverride: 'managed-channel-key',
        baseUrlOverride: 'https://managed-channel.example/v1/',
      },
    )

    expect(response.status).toBe(200)
    await response.text()

    expect(mocks.fetch).toHaveBeenCalledTimes(1)
    const [url, init] = mocks.fetch.mock.calls[0] as [string, RequestInit]
    const headers = init.headers as Record<string, string>

    expect(url).toBe('https://managed-channel.example/v1/messages')
    expect(url).not.toContain('environment.invalid')
    expect(headers['x-api-key']).toBe('managed-channel-key')
    expect(headers['x-api-key']).not.toBe('environment-key-must-not-be-used')
    expect(JSON.parse(String(init.body))).toMatchObject({ stream: true })
  })
})

function anthropicStreamResponse() {
  const events = [
    {
      message: { usage: { input_tokens: 1 } },
      type: 'message_start',
    },
    {
      delta: { stop_reason: 'end_turn' },
      type: 'message_delta',
      usage: { output_tokens: 1 },
    },
    { type: 'message_stop' },
  ]

  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            events
              .map(
                (event) =>
                  `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`,
              )
              .join(''),
          ),
        )
        controller.close()
      },
    }),
    {
      headers: { 'content-type': 'text/event-stream' },
      status: 200,
    },
  )
}
