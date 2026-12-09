import { describe, expect, it } from 'vitest'

import {
  buildActivityWindowSpec,
  fillTimeSeriesBuckets,
  normalizeActivityProvider,
  normalizeActivityRollupMetric,
  normalizeActivityWindow,
  summarizeTimeSeries,
  truncateToBucket,
  type ActivityTimeSeriesRow,
} from '#/lib/activity-analytics.server'

// Zero defaults for the token-breakdown / spend-split fields so legacy test
// literals that only exercise requests/tokens/cost/latency stay readable.
const ZERO_BREAKDOWN = {
  promptTokens: 0,
  completionTokens: 0,
  cachedTokens: 0,
  spendMicroUsd: 0,
  byokMicroUsd: 0,
  unknownCostRequests: 0,
  unknownByokCostRequests: 0,
  unknownSpendCostRequests: 0,
}

describe('normalizeActivityWindow', () => {
  it('accepts the three supported windows and defaults the rest to 24h', () => {
    expect(normalizeActivityWindow('24h')).toBe('24h')
    expect(normalizeActivityWindow('7d')).toBe('7d')
    expect(normalizeActivityWindow('30d')).toBe('30d')
    expect(normalizeActivityWindow('1y')).toBe('24h')
    expect(normalizeActivityWindow(null)).toBe('24h')
    expect(normalizeActivityWindow(undefined)).toBe('24h')
  })
})

describe('normalizeActivityProvider', () => {
  it('preserves a selected provider and treats all or blank values as unfiltered', () => {
    expect(normalizeActivityProvider(' openai ')).toBe('openai')
    expect(normalizeActivityProvider('all')).toBeUndefined()
    expect(normalizeActivityProvider('   ')).toBeUndefined()
    expect(normalizeActivityProvider(undefined)).toBeUndefined()
  })
})

describe('normalizeActivityRollupMetric', () => {
  it('accepts every supported rollup metric and defaults unsupported values to requests', () => {
    expect(normalizeActivityRollupMetric('tokens')).toBe('tokens')
    expect(normalizeActivityRollupMetric('requests')).toBe('requests')
    expect(normalizeActivityRollupMetric('cost')).toBe('cost')
    expect(normalizeActivityRollupMetric('latency')).toBe('latency')
    expect(normalizeActivityRollupMetric('spend')).toBe('requests')
    expect(normalizeActivityRollupMetric(undefined)).toBe('requests')
  })
})

describe('truncateToBucket', () => {
  it('aligns to the start of the hour (UTC)', () => {
    const aligned = truncateToBucket(new Date('2026-06-25T13:47:21.500Z'), 'hour')
    expect(aligned.toISOString()).toBe('2026-06-25T13:00:00.000Z')
  })

  it('aligns to the start of the day (UTC)', () => {
    const aligned = truncateToBucket(new Date('2026-06-25T13:47:21.500Z'), 'day')
    expect(aligned.toISOString()).toBe('2026-06-25T00:00:00.000Z')
  })
})

describe('buildActivityWindowSpec', () => {
  it('24h spans 24 hourly buckets ending at the current hour', () => {
    const spec = buildActivityWindowSpec('24h', new Date('2026-06-25T13:47:00Z'))
    expect(spec.bucketUnit).toBe('hour')
    expect(spec.bucketCount).toBe(24)
    // 24 hourly buckets ending at 13:00 -> first bucket is 23h earlier.
    expect(spec.since.toISOString()).toBe('2026-06-24T14:00:00.000Z')
  })

  it('7d spans 7 daily buckets ending at the current day', () => {
    const spec = buildActivityWindowSpec('7d', new Date('2026-06-25T13:47:00Z'))
    expect(spec.bucketUnit).toBe('day')
    expect(spec.bucketCount).toBe(7)
    expect(spec.since.toISOString()).toBe('2026-06-19T00:00:00.000Z')
  })

  it('30d spans 30 daily buckets', () => {
    const spec = buildActivityWindowSpec('30d', new Date('2026-06-25T00:00:00Z'))
    expect(spec.bucketCount).toBe(30)
    expect(spec.since.toISOString()).toBe('2026-05-27T00:00:00.000Z')
  })
})

describe('fillTimeSeriesBuckets', () => {
  it('back-fills empty buckets with zeros and preserves traffic buckets', () => {
    const spec = buildActivityWindowSpec('24h', new Date('2026-06-25T03:00:00Z'))
    // Only two buckets have traffic; the helper must emit all 24 in order.
    const rows: Array<ActivityTimeSeriesRow> = [
      {
        ...ZERO_BREAKDOWN,
        bucketStart: spec.since.toISOString(),
        requests: 3,
        totalTokens: 300,
        costMicroUsd: 1_500,
        avgLatencyMs: 800,
        p50LatencyMs: 750,
        latencySamples: 3,
      },
      {
        ...ZERO_BREAKDOWN,
        // current (last) bucket
        bucketStart: '2026-06-25T03:00:00.000Z',
        requests: 5,
        totalTokens: 500,
        costMicroUsd: 2_500,
        avgLatencyMs: 1_200,
        p50LatencyMs: 1_100,
        latencySamples: 4,
      },
    ]

    const points = fillTimeSeriesBuckets(rows, spec)

    expect(points).toHaveLength(24)
    expect(points[0]).toMatchObject({ requests: 3, totalTokens: 300, costMicroUsd: 1_500 })
    expect(points[1]).toMatchObject({
      requests: 0,
      totalTokens: 0,
      costMicroUsd: 0,
      avgLatencyMs: null,
      p50LatencyMs: null,
      latencySamples: 0,
    })
    expect(points[23]).toMatchObject({ requests: 5, totalTokens: 500, costMicroUsd: 2_500 })
    // Bucket keys are contiguous and one hour apart.
    expect(points[0].bucketStart).toBe('2026-06-24T04:00:00.000Z')
    expect(points[1].bucketStart).toBe('2026-06-24T05:00:00.000Z')
  })
})

describe('summarizeTimeSeries', () => {
  it('sums tokens/cost/requests and sample-weights average latency (micro-USD)', () => {
    const totals = summarizeTimeSeries([
      { ...ZERO_BREAKDOWN, bucketStart: 'a', requests: 4, totalTokens: 100, costMicroUsd: 1_000, avgLatencyMs: 1_000, p50LatencyMs: 900, latencySamples: 2 },
      { ...ZERO_BREAKDOWN, bucketStart: 'b', requests: 8, totalTokens: 400, costMicroUsd: 4_000, avgLatencyMs: 500, p50LatencyMs: 450, latencySamples: 8 },
      { ...ZERO_BREAKDOWN, bucketStart: 'c', requests: 3, totalTokens: 0, costMicroUsd: 0, avgLatencyMs: null, p50LatencyMs: null, latencySamples: 0 },
    ])

    expect(totals.requests).toBe(15)
    expect(totals.totalTokens).toBe(500)
    expect(totals.costMicroUsd).toBe(5_000)
    // (2*1000 + 8*500) / 10 = 600. Five requests without latency
    // evidence are excluded from the latency denominator.
    expect(totals.avgLatencyMs).toBe(600)
    expect(totals.latencySamples).toBe(10)
  })

  it('reports null average latency when requests have no latency samples', () => {
    const totals = summarizeTimeSeries([
      { ...ZERO_BREAKDOWN, bucketStart: 'a', requests: 4, totalTokens: 0, costMicroUsd: 0, avgLatencyMs: null, p50LatencyMs: null, latencySamples: 0 },
    ])
    expect(totals.avgLatencyMs).toBeNull()
    expect(totals.latencySamples).toBe(0)
  })

  it('sums token breakdown / spend-vs-byok and derives cache hit rate', () => {
    const totals = summarizeTimeSeries([
      {
        ...ZERO_BREAKDOWN,
        bucketStart: 'a', requests: 2, totalTokens: 300, costMicroUsd: 3_000,
        avgLatencyMs: null, p50LatencyMs: null, latencySamples: 0,
        promptTokens: 200, completionTokens: 100, cachedTokens: 50,
        spendMicroUsd: 2_000, byokMicroUsd: 1_000,
      },
      {
        ...ZERO_BREAKDOWN,
        bucketStart: 'b', requests: 3, totalTokens: 600, costMicroUsd: 6_000,
        avgLatencyMs: null, p50LatencyMs: null, latencySamples: 0,
        promptTokens: 200, completionTokens: 400, cachedTokens: 150,
        spendMicroUsd: 4_000, byokMicroUsd: 2_000,
      },
    ])

    expect(totals.promptTokens).toBe(400)
    expect(totals.completionTokens).toBe(500)
    expect(totals.cachedTokens).toBe(200)
    expect(totals.spendMicroUsd).toBe(6_000)
    expect(totals.byokMicroUsd).toBe(3_000)
    // cached / prompt = 200 / 400 = 0.5
    expect(totals.cacheHitRate).toBe(0.5)
  })

  it('reports zero cache hit rate when there were no prompt tokens', () => {
    const totals = summarizeTimeSeries([
      { ...ZERO_BREAKDOWN, bucketStart: 'a', requests: 0, totalTokens: 0, costMicroUsd: 0, avgLatencyMs: null, p50LatencyMs: null, latencySamples: 0 },
    ])
    expect(totals.cacheHitRate).toBe(0)
  })
})

describe('fillTimeSeriesBuckets (token breakdown / spend split)', () => {
  it('back-fills the new breakdown fields with zeros and preserves traffic buckets', () => {
    const spec = buildActivityWindowSpec('24h', new Date('2026-06-25T03:00:00Z'))
    const rows: Array<ActivityTimeSeriesRow> = [
      {
        ...ZERO_BREAKDOWN,
        bucketStart: '2026-06-25T03:00:00.000Z',
        requests: 5, totalTokens: 500, costMicroUsd: 2_500,
        avgLatencyMs: 1_200, p50LatencyMs: 1_100,
        latencySamples: 5,
        promptTokens: 300, completionTokens: 200, cachedTokens: 120,
        spendMicroUsd: 1_500, byokMicroUsd: 1_000,
      },
    ]

    const points = fillTimeSeriesBuckets(rows, spec)

    expect(points).toHaveLength(24)
    expect(points[0]).toMatchObject({
      promptTokens: 0, completionTokens: 0, cachedTokens: 0,
      spendMicroUsd: 0, byokMicroUsd: 0,
    })
    expect(points[23]).toMatchObject({
      promptTokens: 300, completionTokens: 200, cachedTokens: 120,
      spendMicroUsd: 1_500, byokMicroUsd: 1_000,
    })
  })
})


describe('unknown cost evidence', () => {
  it('preserves unknown request counts while summing only known cost and tokens', () => {
    const spec = buildActivityWindowSpec('24h', new Date('2026-06-25T03:00:00Z'))
    const points = fillTimeSeriesBuckets([{
      ...ZERO_BREAKDOWN,
      bucketStart: spec.since.toISOString(),
      requests: 3, totalTokens: 200, costMicroUsd: 1000,
      spendMicroUsd: 1000, byokMicroUsd: 0,
      unknownCostRequests: 2, unknownByokCostRequests: 2,
      avgLatencyMs: null, p50LatencyMs: null, latencySamples: 0,
    }], spec)
    expect(points[0]).toMatchObject({ unknownCostRequests: 2, unknownByokCostRequests: 2 })
    expect(points[1]).toMatchObject({ unknownCostRequests: 0, unknownByokCostRequests: 0 })
    expect(summarizeTimeSeries(points)).toMatchObject({
      requests: 3, totalTokens: 200, costMicroUsd: 1000,
      byokMicroUsd: 0, unknownCostRequests: 2, unknownByokCostRequests: 2,
    })
  })
})
