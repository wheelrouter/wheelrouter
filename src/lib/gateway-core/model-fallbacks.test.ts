import { describe, expect, it } from 'vitest'

import { readRequestedModelIds } from '#/lib/gateway-core/model-fallbacks'

describe('model fallback request parsing', () => {
  it('orders the primary model before OpenRouter-style models fallbacks', () => {
    expect(
      readRequestedModelIds({
        model: 'openai/gpt-4.1-mini',
        models: ['anthropic/claude-sonnet-4.5', 'gemini/gemini-2.5-flash'],
      }),
    ).toEqual([
      'openai/gpt-4.1-mini',
      'anthropic/claude-sonnet-4.5',
      'gemini/gemini-2.5-flash',
    ])
  })

  it('supports models-only fallback requests and removes duplicate ids', () => {
    expect(
      readRequestedModelIds({
        models: [
          'openai/gpt-4.1-mini',
          'openai/gpt-4.1-mini',
          'openai/gpt-4o-mini',
        ],
      }),
    ).toEqual(['openai/gpt-4.1-mini', 'openai/gpt-4o-mini'])
  })
})
