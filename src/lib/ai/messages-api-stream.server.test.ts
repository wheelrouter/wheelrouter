import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ chat: vi.fn() }))

vi.mock('#/lib/ai/chat-completions-api.server', () => ({
  handleChatCompletionsApiPost: mocks.chat,
}))

import { handleMessagesApiPost } from './messages-api.server'

beforeEach(() => mocks.chat.mockReset())

describe('Messages API streaming HTTP boundary', () => {
  it('uses the shared chat execution and accounting path with a real stream request', async () => {
    mocks.chat.mockResolvedValue(
      new Response(
        [
          event({
            id: 'msg_1',
            model: 'anthropic/claude-sonnet',
            choices: [],
            usage: { prompt_tokens: 4 },
          }),
          event({
            id: 'msg_1',
            model: 'anthropic/claude-sonnet',
            choices: [
              {
                index: 0,
                delta: { content: 'Hello' },
                finish_reason: null,
              },
            ],
          }),
          event({
            id: 'msg_1',
            model: 'anthropic/claude-sonnet',
            choices: [
              { index: 0, delta: {}, finish_reason: 'stop' },
            ],
          }),
          event({
            id: 'msg_1',
            model: 'anthropic/claude-sonnet',
            choices: [],
            usage: {
              prompt_tokens: 4,
              completion_tokens: 2,
              total_tokens: 6,
            },
          }),
          'data: [DONE]\n\n',
        ].join(''),
        {
          headers: {
            'content-type': 'text/event-stream',
            'x-generation-id': 'msg_1',
          },
        },
      ),
    )
    const request = new Request('https://gateway.example.test/messages', {
      method: 'POST',
      headers: {
        authorization: 'Bearer fixture',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'anthropic/claude-sonnet',
        max_tokens: 16,
        stream: true,
        messages: [{ role: 'user', content: 'Hi' }],
      }),
    })

    const response = await handleMessagesApiPost(request)
    expect(mocks.chat).toHaveBeenCalledOnce()
    const forwarded = mocks.chat.mock.calls[0]![0] as Request
    await expect(forwarded.json()).resolves.toMatchObject({
      model: 'anthropic/claude-sonnet',
      stream: true,
      messages: [{ role: 'user', content: 'Hi' }],
    })
    expect(forwarded.headers.get('authorization')).toBe('Bearer fixture')
    const output = await response.text()
    expect(output).toContain('event: content_block_delta')
    expect(output).toContain('event: message_stop')
    expect(output).toContain('"input_tokens":4')
    expect(output).toContain('"output_tokens":2')
  })

  it('does not expose upstream diagnostics from a failed provider response', async () => {
    mocks.chat.mockResolvedValue(
      Response.json(
        { error: { message: 'private host token=secret', code: 'upstream_error' } },
        { status: 502 },
      ),
    )
    const response = await handleMessagesApiPost(
      new Request('https://gateway.example.test/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: 'anthropic/claude-sonnet',
          max_tokens: 16,
          stream: true,
          messages: [{ role: 'user', content: 'Hi' }],
        }),
      }),
    )
    expect(response.status).toBe(502)
    await expect(response.json()).resolves.toEqual({
      type: 'error',
      error: {
        type: 'api_error',
        message: 'Upstream provider request failed.',
      },
    })
  })
})

function event(value: Record<string, unknown>) {
  return `data: ${JSON.stringify(value)}\n\n`
}
