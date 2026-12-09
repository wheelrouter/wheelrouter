import { describe, expect, it } from 'vitest'

import {
  type ProviderChannelCandidate,
  selectProviderChannels,
} from '#/lib/ai/provider-channel-policy'

describe('provider channel policy', () => {
  const channels = [
    buildChannel({
      id: 'slow-openai',
      provider: 'openai',
      priority: 20,
      weight: 50,
      failureCount: 0,
    }),
    buildChannel({
      id: 'fast-openai',
      provider: 'openai',
      priority: 10,
      weight: 100,
      failureCount: 0,
    }),
    buildChannel({
      id: 'degraded-openai',
      provider: 'openai',
      priority: 10,
      weight: 200,
      failureCount: 3,
    }),
    buildChannel({
      id: 'disabled-anthropic',
      provider: 'anthropic',
      status: 'disabled',
    }),
  ] satisfies Array<ProviderChannelCandidate>

  it('selects enabled channels by group, model, priority, health, and weight', () => {
    const selected = selectProviderChannels({
      channels,
      model: 'gpt-4.1-mini',
      required: {
        json: false,
        stream: false,
        tools: false,
      },
    })

    expect(selected.map((channel) => channel.id)).toEqual([
      'fast-openai',
      'degraded-openai',
      'slow-openai',
    ])
  })

  it('filters channels that cannot satisfy required capabilities', () => {
    const selected = selectProviderChannels({
      channels: [
        buildChannel({
          id: 'json-openai',
          provider: 'openai',
          features: {
            streaming: true,
            structuredOutputs: true,
            tools: false,
          },
        }),
        buildChannel({
          id: 'plain-anthropic',
          provider: 'anthropic',
          features: {
            streaming: false,
            structuredOutputs: false,
            tools: false,
          },
        }),
      ],
      model: 'gpt-4.1-mini',
      required: {
        json: true,
        stream: true,
        tools: false,
      },
    })

    expect(selected.map((channel) => channel.id)).toEqual(['json-openai'])
  })

  it('honors explicit provider order before priority ranking', () => {
    const selected = selectProviderChannels({
      channels: [
        buildChannel({
          id: 'openai-primary',
          provider: 'openai',
          priority: 1,
        }),
        buildChannel({
          id: 'gemini-preferred',
          provider: 'gemini',
          priority: 100,
        }),
      ],
      model: 'gpt-4.1-mini',
      providerOrder: ['gemini', 'openai'],
      required: {
        json: false,
        stream: false,
        tools: false,
      },
    })

    expect(selected.map((channel) => channel.id)).toEqual([
      'gemini-preferred',
      'openai-primary',
    ])
  })

  it('restricts selection to the active provider route when requested', () => {
    const selected = selectProviderChannels({
      allowedProviders: ['anthropic'],
      channels: [
        buildChannel({ id: 'openai-primary', provider: 'openai' }),
        buildChannel({ id: 'anthropic-primary', provider: 'anthropic' }),
      ],
      model: 'gpt-4.1-mini',
      required: { json: false, stream: false, tools: false },
    })

    expect(selected.map((channel) => channel.id)).toEqual(['anthropic-primary'])
  })

  it('uses a repeatable request seed for weighted rotation within an equal-ranked bucket', () => {
    const equalRanked = [
      buildChannel({ id: 'heavy', weight: 9 }),
      buildChannel({ id: 'light', weight: 1 }),
    ]
    const firstSelections = Array.from({ length: 100 }, (_, index) =>
      selectProviderChannels({
        channels: equalRanked,
        model: 'gpt-4.1-mini',
        requestSeed: `request-${index}`,
        required: { json: false, stream: false, tools: false },
      })[0]?.id,
    )

    expect(new Set(firstSelections)).toEqual(new Set(['heavy', 'light']))
    expect(firstSelections.filter(id => id === 'heavy').length).toBeGreaterThan(
      firstSelections.filter(id => id === 'light').length,
    )
    expect(
      selectProviderChannels({
        channels: equalRanked,
        model: 'gpt-4.1-mini',
        requestSeed: 'repeatable',
        required: { json: false, stream: false, tools: false },
      }).map(channel => channel.id),
    ).toEqual(
      selectProviderChannels({
        channels: equalRanked,
        model: 'gpt-4.1-mini',
        requestSeed: 'repeatable',
        required: { json: false, stream: false, tools: false },
      }).map(channel => channel.id),
    )
  })

  it('keeps zero-weight and degraded channels as fallbacks while excluding disabled channels', () => {
    const selected = selectProviderChannels({
      channels: [
        buildChannel({ id: 'zero-weight', weight: 0 }),
        buildChannel({ id: 'weighted', weight: 1 }),
        buildChannel({ id: 'degraded', status: 'degraded', weight: 100 }),
        buildChannel({ id: 'disabled', status: 'disabled', weight: 1000 }),
      ],
      model: 'gpt-4.1-mini',
      requestSeed: 'fallback-order',
      required: { json: false, stream: false, tools: false },
    })

    expect(selected.map(channel => channel.id)).toEqual([
      'weighted',
      'zero-weight',
      'degraded',
    ])
  })

  it('keeps provider order, priority, and failure count ahead of weighted rotation', () => {
    const selected = selectProviderChannels({
      channels: [
        buildChannel({ id: 'preferred-provider', provider: 'gemini', priority: 100, failureCount: 10, weight: 0 }),
        buildChannel({ id: 'lower-priority', priority: 20, weight: 100 }),
        buildChannel({ id: 'healthier', priority: 10, failureCount: 0, weight: 0 }),
        buildChannel({ id: 'less-healthy', priority: 10, failureCount: 1, weight: 100 }),
      ],
      model: 'gpt-4.1-mini',
      providerOrder: ['gemini', 'openai'],
      requestSeed: 'precedence',
      required: { json: false, stream: false, tools: false },
    })

    expect(selected.map(channel => channel.id)).toEqual([
      'preferred-provider',
      'healthier',
      'less-healthy',
      'lower-priority',
    ])
  })

  it.each([
    { label: 'negative priority', channel: { priority: -1 } },
    { label: 'negative weight', channel: { weight: -1 } },
    { label: 'negative failure count', channel: { failureCount: -1 } },
    { label: 'illegal channel group', channel: { routingGroup: '../private' } },
    { label: 'illegal supported model', channel: { supportedModels: ['../private model'] } },
  ])('fails closed for $label', ({ channel }) => {
    expect(selectProviderChannels({
      channels: [buildChannel(channel)],
      model: 'gpt-4.1-mini',
      requestSeed: 'invalid',
      required: { json: false, stream: false, tools: false },
    })).toEqual([])
  })

  it('fails closed for duplicate channel IDs', () => {
    expect(selectProviderChannels({
      channels: [buildChannel({ id: 'duplicate' }), buildChannel({ id: 'duplicate' })],
      model: 'gpt-4.1-mini',
      required: { json: false, stream: false, tools: false },
    })).toEqual([])
  })

  it.each([
    { model: '../private model', routingGroup: 'default' },
    { model: 'gpt-4.1-mini', routingGroup: '../private' },
  ])('fails closed for illegal model/group input', ({ model, routingGroup }) => {
    expect(selectProviderChannels({
      channels: [buildChannel({})],
      model,
      routingGroup,
      required: { json: false, stream: false, tools: false },
    })).toEqual([])
  })
})

function buildChannel(
  overrides: Partial<ProviderChannelCandidate>,
): ProviderChannelCandidate {
  return {
    failureCount: 0,
    features: {
      streaming: true,
      structuredOutputs: true,
      tools: false,
    },
    id: 'channel',
    name: 'Channel',
    priority: 100,
    provider: 'openai',
    routingGroup: 'default',
    status: 'enabled',
    supportedModels: [],
    weight: 100,
    ...overrides,
  }
}
