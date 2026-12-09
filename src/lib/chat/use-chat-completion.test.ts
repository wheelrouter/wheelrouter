import { describe, expect, it, vi } from 'vitest'

import {
  createChatFailureRecovery,
  readChatCompletionStream,
  validateChatCompletionStream,
} from '#/lib/chat/use-chat-completion'

const usage = {
  completion_tokens: 7,
  prompt_tokens: 11,
  total_tokens: 18,
}

describe('Chat failure generation recovery', () => {
  it('links the current failed generation to session-backed Dashboard evidence', () => {
    const recovery = createChatFailureRecovery({
      errorCode: 'guardrail_blocked',
      errorMessage: 'Request blocked by guardrail',
      httpStatus: 403,
      modelId: 'openai/gpt-4.1-mini',
      providerPreflight: null,
      responseId: 'gen/failure one',
      roomId: 'room-1',
      t: (key) => key,
    })

    expect(recovery.response_id).toBe('gen/failure one')
    expect(recovery.next_actions[0]).toEqual({
      href: '/dashboard?generation=gen%2Ffailure%20one&receipt_source=chat#usage',
      label: 'chat.openActivity',
    })
  })

  it('does not invent generation evidence when the response has no id', () => {
    const recovery = createChatFailureRecovery({
      errorMessage: 'Network unavailable',
      httpStatus: 0,
      modelId: 'openai/gpt-4.1-mini',
      providerPreflight: null,
      roomId: 'room-1',
      t: (key) => key,
    })

    expect(recovery.response_id).toBeNull()
    expect(recovery.next_actions[0]?.href).not.toContain('generation=')
  })
})

describe('Chat completion streams', () => {
  it('uses the response header as the canonical generation id', async () => {
    const onContent = vi.fn()
    const response = new Response(
      [
        'data: {"id":"gen_123","choices":[{"delta":{"content":"Hello"}}]}',
        '',
        `data: ${JSON.stringify({ choices: [], id: 'gen_123', usage })}`,
        '',
        'data: [DONE]',
        '',
      ].join('\n'),
      {
        headers: {
          'content-type': 'text/event-stream',
          'x-generation-id': 'gateway_generation_123',
        },
      },
    )

    const result = await readChatCompletionStream(response, { onContent })

    expect(result).toMatchObject({
      chunk_count: 2,
      completed: true,
      content: 'Hello',
      response_id: 'gateway_generation_123',
      stream_error: null,
      tool_calls: [],
      usage,
    })
    expect(validateChatCompletionStream(result)).toEqual({
      generation_id: 'gateway_generation_123',
      ok: true,
    })
    expect(onContent).toHaveBeenCalledWith('Hello')
  })

  it.each([
    [
      'missing [DONE]',
      { completed: false },
      'incomplete_stream_response',
    ],
    [
      'empty content',
      { content: '' },
      'empty_stream_response',
    ],
    [
      'invalid usage',
      { usage: { ...usage, total_tokens: 19 } },
      'invalid_stream_usage',
    ],
  ])('rejects %s', (_name, override, expectedCode) => {
    const result = {
      chunk_count: 2,
      completed: true,
      content: 'Hello',
      response_id: 'gen_123',
      stream_error: null,
      tool_calls: [],
      usage,
      ...override,
    }

    expect(validateChatCompletionStream(result)).toMatchObject({
      code: expectedCode,
      ok: false,
    })
  })

  it('preserves a successful stream when generation evidence is unavailable', async () => {
    const response = new Response(
      [
        'data: {"id":"provider_response_123","choices":[{"delta":{"content":"Hello"}}]}',
        '',
        `data: ${JSON.stringify({ choices: [], id: 'provider_response_123', usage })}`,
        '',
        'data: [DONE]',
        '',
      ].join('\n'),
      { headers: { 'content-type': 'text/event-stream' } },
    )

    const result = await readChatCompletionStream(response, { onContent: vi.fn() })

    expect(result.response_id).toBeNull()
    expect(validateChatCompletionStream(result)).toEqual({
      generation_id: null,
      ok: true,
    })
  })

  it('preserves canonical OpenRouter mid-stream errors', async () => {
    const response = new Response(
      [
        'data: {"id":"gen_error","choices":[{"delta":{"content":"Partial"}}]}',
        '',
        'data: {"id":"gen_error","object":"chat.completion.chunk","error":{"code":429,"message":"Rate limit exceeded","metadata":{"error_type":"rate_limit_exceeded"}},"choices":[{"delta":{"content":""},"finish_reason":"error"}]}',
        '',
      ].join('\n'),
      { headers: { 'content-type': 'text/event-stream' } },
    )

    const result = await readChatCompletionStream(response, {
      onContent: vi.fn(),
    })

    expect(result).toMatchObject({
      completed: false,
      content: 'Partial',
      response_id: null,
      stream_error: {
        code: 'rate_limit_exceeded',
        message: 'Rate limit exceeded',
        status_code: 429,
      },
    })
    expect(validateChatCompletionStream(result)).toEqual({
      code: 'rate_limit_exceeded',
      message: 'Rate limit exceeded',
      ok: false,
    })
  })

  it('assembles parallel streaming tool calls without requiring text content', async () => {
    const onToolCalls = vi.fn()
    const response = new Response(
      [
        'data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"call_weather","type":"function","function":{"name":"get_weather","arguments":"{\\"city\\":"}},{"index":1,"id":"call_time","type":"function","function":{"name":"get_time","arguments":"{\\"zone\\":"}}]}}]}',
        '',
        'data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":1,"function":{"arguments":"\\"UTC\\"}"}},{"index":0,"function":{"arguments":"\\"Paris\\"}"}}]},"finish_reason":"tool_calls"}]}',
        '',
        `data: ${JSON.stringify({ choices: [], usage })}`,
        '',
        'data: [DONE]',
        '',
      ].join('\n'),
      {
        headers: {
          'content-type': 'text/event-stream',
          'x-generation-id': 'gateway_tools_123',
        },
      },
    )

    const result = await readChatCompletionStream(response, {
      onContent: vi.fn(),
      onToolCalls,
    })

    expect(result.content).toBe('')
    expect(result.tool_calls).toEqual([
      {
        function: {
          arguments: '{"city":"Paris"}',
          name: 'get_weather',
        },
        id: 'call_weather',
        index: 0,
        type: 'function',
      },
      {
        function: {
          arguments: '{"zone":"UTC"}',
          name: 'get_time',
        },
        id: 'call_time',
        index: 1,
        type: 'function',
      },
    ])
    expect(validateChatCompletionStream(result)).toEqual({
      generation_id: 'gateway_tools_123',
      ok: true,
    })
    expect(onToolCalls).toHaveBeenLastCalledWith(result.tool_calls)
  })

  it('rejects incomplete streaming tool call arguments', () => {
    expect(
      validateChatCompletionStream({
        chunk_count: 2,
        completed: true,
        content: '',
        response_id: 'gen_tools_invalid',
        stream_error: null,
        tool_calls: [
          {
            function: {
              arguments: '{"city":',
              name: 'get_weather',
            },
            id: 'call_weather',
            index: 0,
            type: 'function',
          },
        ],
        usage,
      }),
    ).toMatchObject({
      code: 'invalid_stream_tool_calls',
      ok: false,
    })
  })
})
