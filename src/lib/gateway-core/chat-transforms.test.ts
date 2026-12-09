import { afterEach, describe, expect, it } from 'vitest'

import { applyChatRequestTransforms } from '#/lib/gateway-core/chat-transforms'

describe('chat request transforms', () => {
  afterEach(() => {
    delete process.env.AI_GATEWAY_MIDDLE_OUT_MAX_MESSAGES
  })

  it('keeps requests unchanged when no supported transform is requested', () => {
    const body = {
      messages: [{ content: 'hi', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
    }

    expect(applyChatRequestTransforms(body)).toEqual({
      appliedTransforms: [],
      body,
    })
  })

  it('preserves the first message and newest messages for middle-out', () => {
    process.env.AI_GATEWAY_MIDDLE_OUT_MAX_MESSAGES = '4'

    const result = applyChatRequestTransforms({
      messages: [
        { content: 'system guardrails', role: 'system' },
        { content: 'old question', role: 'user' },
        { content: 'old answer', role: 'assistant' },
        { content: 'newer question', role: 'user' },
        { content: 'newer answer', role: 'assistant' },
        { content: 'latest question', role: 'user' },
      ],
      model: 'openai/gpt-4.1-mini',
      transforms: ['middle-out'],
    })

    expect(result.appliedTransforms).toEqual(['middle-out'])
    expect(result.body.messages).toEqual([
      { content: 'system guardrails', role: 'system' },
      { content: 'newer question', role: 'user' },
      { content: 'newer answer', role: 'assistant' },
      { content: 'latest question', role: 'user' },
    ])
  })
})
