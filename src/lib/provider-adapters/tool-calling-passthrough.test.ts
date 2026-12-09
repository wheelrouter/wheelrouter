import { describe, expect, it } from 'vitest'

import { toProviderChatCompletionBody } from '#/lib/provider-adapters/chat-completions.server'

// Certification: OpenAI-style tool-calling requests pass through the
// OpenAI-compatible adapter path (OpenAI itself plus deepseek/gemini/groq/
// mistral/together/xai) untouched, so the caller can run the tool loop.
// Pass-through only — no gateway-side tool execution. Fixture-driven; no live
// provider calls.

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_weather',
      description: 'Get the current weather for a city',
      parameters: {
        type: 'object',
        properties: { city: { type: 'string' } },
        required: ['city'],
      },
    },
  },
]

describe('OpenAI-compatible tool-calling pass-through (cert 2a/2c)', () => {
  it('forwards tools[] and tool_choice verbatim to the upstream provider', () => {
    const forwarded = toProviderChatCompletionBody(
      {
        messages: [{ role: 'user', content: 'weather in Paris?' }],
        model: 'openai/gpt-4.1-mini',
        tools: TOOLS,
        tool_choice: { type: 'function', function: { name: 'get_weather' } },
      },
      { model: 'gpt-4.1-mini' },
    )

    expect(forwarded.tools).toEqual(TOOLS)
    expect(forwarded.tool_choice).toEqual({
      type: 'function',
      function: { name: 'get_weather' },
    })
    expect(forwarded.model).toBe('gpt-4.1-mini')
  })

  it('round-trips a follow-up turn carrying assistant tool_calls and a role:tool result', () => {
    // The full OpenAI multi-turn tool loop: user -> assistant(tool_calls) ->
    // tool(result). All three messages must survive the gateway-only strip so
    // the provider can continue the loop.
    const messages = [
      { role: 'user', content: 'weather in Paris?' },
      {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'call_1',
            type: 'function',
            function: {
              name: 'get_weather',
              arguments: JSON.stringify({ city: 'Paris' }),
            },
          },
        ],
      },
      {
        role: 'tool',
        tool_call_id: 'call_1',
        content: '{"tempC":18}',
      },
    ]

    const forwarded = toProviderChatCompletionBody(
      {
        messages,
        model: 'openai/gpt-4.1-mini',
        tools: TOOLS,
      },
      { model: 'gpt-4.1-mini' },
    )

    // Messages (incl. tool_calls + role:tool) pass through unchanged.
    expect(forwarded.messages).toEqual(messages)
    expect(forwarded.tools).toEqual(TOOLS)
  })

  it('does not strip parallel_tool_calls (a real OpenAI tool param)', () => {
    const forwarded = toProviderChatCompletionBody(
      {
        messages: [{ role: 'user', content: 'hi' }],
        model: 'openai/gpt-4.1-mini',
        tools: TOOLS,
        parallel_tool_calls: false,
      },
      { model: 'gpt-4.1-mini' },
    )

    expect(forwarded.parallel_tool_calls).toBe(false)
  })
})
