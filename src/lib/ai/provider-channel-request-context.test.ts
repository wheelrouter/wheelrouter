import { describe, expect, it } from 'vitest'

import { extractProviderChannelRequestContext } from '#/lib/ai/provider-channel-request-context'

describe('provider channel request context', () => {
  it('extracts the minimum frozen selection context from a verified chat body', () => {
    const context = extractProviderChannelRequestContext(
      {
        messages: [{ content: 'Use a tool', role: 'user' }],
        provider: { order: ['groq', 'openai'] },
        response_format: { type: 'json_schema' },
        stream: true,
        tools: [{ type: 'function' }],
      },
      { requestSeed: 'request-123' },
    )

    expect(context).toEqual({
      providerOrder: ['groq', 'openai'],
      requestSeed: 'request-123',
      required: {
        json: true,
        stream: true,
        tools: true,
      },
    })
    expect(Object.isFrozen(context)).toBe(true)
    expect(Object.isFrozen(context.providerOrder)).toBe(true)
    expect(Object.isFrozen(context.required)).toBe(true)
  })

  it.each(['json_object', 'json_schema']) (
    'requires structured-output support for response_format.type=%s',
    (type) => {
      expect(
        extractProviderChannelRequestContext({
          response_format: { type },
        }).required.json,
      ).toBe(true)
    },
  )

  it('requires tools only for a non-empty tools array', () => {
    expect(extractProviderChannelRequestContext({ tools: [] }).required.tools).toBe(false)
    expect(
      extractProviderChannelRequestContext({
        tool_choice: 'auto',
        tools: [{ type: 'function' }],
      }).required.tools,
    ).toBe(true)
  })

  it('omits invalid provider, order, and seed input instead of leaking it', () => {
    const invalidContexts = [
      extractProviderChannelRequestContext(
        { provider: 'openai' },
        { requestSeed: '' },
      ),
      extractProviderChannelRequestContext(
        { provider: { order: ['openai', 'unknown-provider'] } },
        { requestSeed: ' request-123 ' },
      ),
      extractProviderChannelRequestContext(
        { provider: { order: ['openai', 'openai'] } },
        { requestSeed: 'x'.repeat(257) },
      ),
    ]

    for (const context of invalidContexts) {
      expect(context).toEqual({
        required: { json: false, stream: false, tools: false },
      })
    }
  })

  it('accepts an explicit provider order without retaining caller-owned arrays', () => {
    const providerOrder = ['anthropic', 'openai']
    const context = extractProviderChannelRequestContext(
      {},
      { providerOrder, requestSeed: 'stable-seed' },
    )

    providerOrder.reverse()

    expect(context.providerOrder).toEqual(['anthropic', 'openai'])
    expect(context.providerOrder).not.toBe(providerOrder)
  })

  it.each(['bytedance-seed', 'tencent', 'qwen', 'baidu', 'z-ai'])(
    'accepts provider order entry %s',
    (provider) => {
      expect(
        extractProviderChannelRequestContext(
          {},
          { providerOrder: [provider] },
        ).providerOrder,
      ).toEqual([provider])
    },
  )
})
