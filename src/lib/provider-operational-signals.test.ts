import { describe, expect, it } from 'vitest'

import { buildProviderOperationalSignals } from '#/lib/usage.server'

describe('provider operational signals', () => {
  it('keeps performance unpublished until each metric has enough valid samples', () => {
    const signals = buildProviderOperationalSignals(
      Array.from({ length: 9 }, (_, index) => ({
        completionTokens: 100,
        latencyMs: 1_000 + index,
        provider: 'openai',
        statusCode: 200,
      })),
    )

    expect(signals.openai).toMatchObject({
      latencyLast30m: {
        p50: null,
      },
      sampleCount: 9,
      status: 0,
      throughputLast30m: {
        p50: null,
      },
      uptimeLast30m: null,
    })
  })

  it('derives performance after the per-metric sample threshold', () => {
    const signals = buildProviderOperationalSignals(
      Array.from({ length: 10 }, () => ({
        completionTokens: 100,
        latencyMs: 1_000,
        provider: 'openai',
        statusCode: 200,
      })),
    )

    expect(signals.openai).toMatchObject({
      latencyLast30m: {
        p50: 1,
      },
      sampleCount: 10,
      status: 0,
      throughputLast30m: {
        p50: 100,
      },
      uptimeLast30m: null,
    })
  })

  it('does not publish a percentile from one valid sample among many failures', () => {
    const signals = buildProviderOperationalSignals(
      Array.from({ length: 100 }, (_, index) => ({
        completionTokens: index === 0 ? 100 : 0,
        latencyMs: 1_000,
        provider: 'openai',
        statusCode: index === 0 ? 200 : 502,
      })),
    )

    expect(signals.openai).toMatchObject({
      latencyLast30m: { p50: null },
      sampleCount: 100,
      status: -1,
      throughputLast30m: { p50: null },
      uptimeLast30m: 1,
    })
  })

  it('marks a provider unavailable only after the uptime sample threshold', () => {
    const signals = buildProviderOperationalSignals(
      Array.from({ length: 100 }, (_, index) => ({
        completionTokens: 0,
        latencyMs: 500 + index,
        provider: 'groq',
        statusCode: index % 2 === 0 ? 500 : 429,
      })),
    )

    expect(signals.groq).toMatchObject({
      latencyLast30m: {
        p50: null,
      },
      sampleCount: 100,
      status: -1,
      throughputLast30m: {
        p50: null,
      },
      uptimeLast30m: 0,
    })
  })

  it('ignores unknown upstream provider labels', () => {
    const signals = buildProviderOperationalSignals([
      {
        completionTokens: 100,
        latencyMs: 1_000,
        provider: 'unknown-provider',
        statusCode: 200,
      },
    ])

    expect(signals).toEqual({})
  })
})
