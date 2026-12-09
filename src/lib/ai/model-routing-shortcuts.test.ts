import { describe, expect, it } from 'vitest'

import {
  applyModelRoutingShortcut,
  readModelRoutingShortcut,
} from '#/lib/ai/model-routing-shortcuts'

describe('OpenRouter model routing shortcuts', () => {
  it('reads nitro and floor suffixes as provider sort hints', () => {
    expect(readModelRoutingShortcut('openai/gpt-4.1-mini:nitro')).toEqual({
      modelId: 'openai/gpt-4.1-mini',
      shortcut: 'nitro',
      sort: 'throughput',
    })
    expect(readModelRoutingShortcut('openai/gpt-4.1-mini:floor')).toEqual({
      modelId: 'openai/gpt-4.1-mini',
      shortcut: 'floor',
      sort: 'price',
    })
  })

  it('applies suffix sort without overwriting explicit provider sort', () => {
    const shortcut = readModelRoutingShortcut('openai/gpt-4.1-mini:nitro')

    expect(shortcut).not.toBeNull()

    if (!shortcut) {
      return
    }

    expect(
      applyModelRoutingShortcut(
        { messages: [], model: 'openai/gpt-4.1-mini' },
        shortcut,
      ),
    ).toMatchObject({
      provider: { sort: 'throughput' },
    })
    expect(
      applyModelRoutingShortcut(
        {
          messages: [],
          model: 'openai/gpt-4.1-mini',
          provider: { sort: 'latency' },
        },
        shortcut,
      ),
    ).toMatchObject({
      provider: { sort: 'latency' },
    })
  })
})
