import { describe, expect, it } from 'vitest'

import { toProviderChatCompletionBody } from '#/lib/provider-adapters/chat-completions.server'

describe('latest OpenAI model request compatibility', () => {
  it.each(['gpt-5.6-sol', 'gpt-5.6-terra'])(
    'normalizes Playground defaults for %s',
    (model) => {
      expect(
        toProviderChatCompletionBody(
          {
            max_tokens: 160,
            messages: [{ content: 'hello', role: 'user' }],
            stream: true,
            temperature: 0.7,
            top_p: 0.9,
          },
          { model },
        ),
      ).toEqual({
        max_completion_tokens: 160,
        messages: [{ content: 'hello', role: 'user' }],
        model,
        stream: true,
        stream_options: { include_usage: true },
      })
    },
  )
})
