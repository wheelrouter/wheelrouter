import { describe, expect, it } from 'vitest'
import { runAutoRouterPlugin } from '#/lib/gateway-core/auto-router-plugin'
import type { GatewayProviderOperationalSignals } from '#/lib/ai/model-endpoints'
import { findGatewayModel } from '#/lib/ai/models'

const healthySignals: GatewayProviderOperationalSignals = {}

describe('auto-router plugin', () => {
  it('selects a fast/cheap model when tradeoff=0', () => {
    const result = runAutoRouterPlugin({
      plugin: { id: 'auto-router', costQualityTradeoff: 0 },
      operationalSignals: healthySignals,
    })
    expect(result).not.toBeNull()
    // fast tier: should pick a model with 'fast' category (low price)
    expect(result!.tier).toBe('fast')
    expect(result!.selectedModelId).toBeTruthy()
    expect(
      findGatewayModel(result!.selectedModelId)?.capabilities.output,
    ).toContain('text')
  })

  it('selects a quality model when tradeoff=10', () => {
    const result = runAutoRouterPlugin({
      plugin: { id: 'auto-router', costQualityTradeoff: 10 },
      operationalSignals: healthySignals,
    })
    expect(result).not.toBeNull()
    expect(result!.tier).toBe('quality')
    expect(
      findGatewayModel(result!.selectedModelId)?.capabilities.output,
    ).toContain('text')
  })

  it('balanced tier is default (tradeoff=7)', () => {
    const result = runAutoRouterPlugin({
      plugin: { id: 'auto-router' },
      operationalSignals: healthySignals,
    })
    expect(result).not.toBeNull()
    expect(result!.tier).toBe('balanced')
    expect(
      findGatewayModel(result!.selectedModelId)?.capabilities.output,
    ).toContain('text')
  })

  it('excludes models from providers with circuit-breaker open (status -1)', () => {
    const deadLatency = { p50: 0, p75: 0, p90: 0, p99: 0 }
    const degradedSignals: GatewayProviderOperationalSignals = {
      openai: { status: -1, latencyLast30m: deadLatency, throughputLast30m: deadLatency, uptimeLast30m: 0 },
      anthropic: { status: -1, latencyLast30m: deadLatency, throughputLast30m: deadLatency, uptimeLast30m: 0 },
      gemini: { status: -1, latencyLast30m: deadLatency, throughputLast30m: deadLatency, uptimeLast30m: 0 },
    }
    const result = runAutoRouterPlugin({
      plugin: { id: 'auto-router', costQualityTradeoff: 7 },
      operationalSignals: degradedSignals,
    })
    expect(result).not.toBeNull()
    // Should fall back to a model NOT from openai/anthropic/gemini
    expect(result!.selectedModelId).not.toMatch(/^(openai|anthropic|gemini)\//)
  })

  it.each([-1, -2, -3, -5, -10] as const)(
    'does not route through unavailable endpoint status %s',
    (status) => {
      const noMetrics = { p50: null, p75: null, p90: null, p99: null }
      const result = runAutoRouterPlugin({
        plugin: {
          id: 'auto-router',
          allowedModels: ['openai/gpt-4.1-mini'],
        },
        operationalSignals: {
          openai: {
            status,
            latencyLast30m: noMetrics,
            throughputLast30m: noMetrics,
            uptimeLast30m: 0,
          },
        },
      })

      expect(result).toBeNull()
    },
  )

  it('keeps status 0 eligible when telemetry is sample_insufficient', () => {
    const result = runAutoRouterPlugin({
      plugin: {
        id: 'auto-router',
        allowedModels: ['openai/gpt-4.1-mini'],
      },
      // No operational sample means the endpoint catalog reports
      // sample_insufficient while retaining the provider's status 0 default.
      operationalSignals: {},
    })

    expect(result).not.toBeNull()
    expect(result!.selectedModelId).toBe('openai/gpt-4.1-mini')
    expect(result!.rejectedCount).toBe(0)
  })

  it('respects allowedModels exact match', () => {
    const result = runAutoRouterPlugin({
      plugin: {
        id: 'auto-router',
        costQualityTradeoff: 5,
        allowedModels: ['anthropic/claude-sonnet-4'],
      },
      operationalSignals: healthySignals,
    })
    expect(result).not.toBeNull()
    expect(result!.selectedModelId).toBe('anthropic/claude-sonnet-4')
  })

  it('respects allowedModels vendor glob (anthropic/*)', () => {
    const result = runAutoRouterPlugin({
      plugin: {
        id: 'auto-router',
        costQualityTradeoff: 5,
        allowedModels: ['anthropic/*'],
      },
      operationalSignals: healthySignals,
    })
    expect(result).not.toBeNull()
    expect(result!.selectedModelId).toMatch(/^anthropic\//)
  })

  it('returns null when allowedModels matches nothing', () => {
    const result = runAutoRouterPlugin({
      plugin: {
        id: 'auto-router',
        allowedModels: ['nonexistent/model'],
      },
      operationalSignals: healthySignals,
    })
    expect(result).toBeNull()
  })

  it('never treats an embedding-only model as a chat candidate', () => {
    const result = runAutoRouterPlugin({
      plugin: {
        id: 'auto-router',
        allowedModels: ['openai/text-embedding-3-small'],
      },
      operationalSignals: healthySignals,
    })

    expect(result).toBeNull()
  })

  it('keeps both fast and quality selections inside the chat-capable pool', () => {
    const fast = runAutoRouterPlugin({
      plugin: { id: 'auto-router', costQualityTradeoff: 0 },
      operationalSignals: healthySignals,
    })
    const quality = runAutoRouterPlugin({
      plugin: { id: 'auto-router', costQualityTradeoff: 10 },
      operationalSignals: healthySignals,
    })
    expect(fast).not.toBeNull()
    expect(quality).not.toBeNull()
    expect(findGatewayModel(fast!.selectedModelId)?.capabilities.output).toContain(
      'text',
    )
    expect(
      findGatewayModel(quality!.selectedModelId)?.capabilities.output,
    ).toContain('text')
    expect(fast!.candidateCount).toBe(quality!.candidateCount)
  })
})
