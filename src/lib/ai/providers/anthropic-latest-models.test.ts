import { describe, expect, it } from 'vitest'

import { toAnthropicPayload } from '#/lib/ai/providers/anthropic.server'

describe('Anthropic latest-model payload compatibility', () => {
  it.each(['claude-sonnet-5', 'claude-opus-4-8'])(
    'omits unsupported sampling controls for %s',
    (model) => {
      expect(
        toAnthropicPayload({
          max_tokens: 128,
          messages: [{ content: 'hello', role: 'user' }],
          model,
          temperature: 0.7,
          top_k: 40,
          top_p: 0.9,
        }),
      ).toEqual({
        max_tokens: 128,
        messages: [{ content: 'hello', role: 'user' }],
        model,
      })
    },
  )

  it('keeps existing sampling behavior for earlier Claude models', () => {
    expect(
      toAnthropicPayload({
        messages: [{ content: 'hello', role: 'user' }],
        model: 'claude-sonnet-4-6',
        temperature: 0.4,
        top_p: 0.8,
      }),
    ).toMatchObject({ temperature: 0.4 })
  })
})
