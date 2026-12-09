import { describe, expect, it } from 'vitest'

import { parseGatewayCliRankingsResponse } from './gateway-cli-rankings'

const validMeta = {
  as_of: '2026-09-25T00:00:00.000Z',
  citation: 'WheelRouter, as of 2026-09-25T00:00:00.000Z',
  end_date: '2026-09-24',
  source: 'WheelRouter',
  start_date: '2026-09-01',
  version: 'v1',
}

const validRow = {
  date: '2026-09-24',
  model_permaslug: 'openai/gpt-4.1-mini',
  total_tokens: '123456',
}

describe('parseGatewayCliRankingsResponse', () => {
  it('returns a deeply frozen allowlisted projection', () => {
    const result = parseGatewayCliRankingsResponse({
      data: [{
        ...validRow,
        user_id: 'private-user',
        api_key: 'private-key',
        raw_usage: { prompt: 'private-prompt' },
      }],
      meta: { ...validMeta, private_metadata: 'private-meta' },
      internal: 'private-envelope',
    }, 20)

    expect(result).toEqual({ object: 'list', data: [validRow], meta: validMeta })
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.data)).toBe(true)
    expect(Object.isFrozen(result.data[0])).toBe(true)
    expect(Object.isFrozen(result.meta)).toBe(true)
    expect(JSON.stringify(result)).not.toMatch(
      /private-user|private-key|private-prompt|private-meta|private-envelope|raw_usage|api_key|user_id/,
    )
  })

  it('preserves the synthetic other row and validates all rows', () => {
    const other = { ...validRow, model_permaslug: 'other', total_tokens: '0' }
    expect(parseGatewayCliRankingsResponse({
      data: [validRow, other],
      meta: validMeta,
    }, 1).data).toEqual([validRow, other])

    expect(() => parseGatewayCliRankingsResponse({
      data: [validRow, other, { ...validRow, model_permaslug: '' }],
      meta: validMeta,
    }, 1)).toThrow('Invalid rankings response')
  })

  it.each([0, 101, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid requested limit %s',
    (limit) => {
      expect(() => parseGatewayCliRankingsResponse({
        data: [],
        meta: validMeta,
      }, limit)).toThrow('Rankings limit must be an integer from 1 to 100')
    },
  )

  it('rejects invalid row fields and out-of-window dates', () => {
    for (const row of [
      { ...validRow, date: '2026-02-30' },
      { ...validRow, date: '2026-08-31' },
      { ...validRow, model_permaslug: '' },
      { ...validRow, model_permaslug: 'x'.repeat(513) },
      { ...validRow, total_tokens: '-1' },
      { ...validRow, total_tokens: '01' },
      { ...validRow, total_tokens: 1 },
    ]) {
      expect(() => parseGatewayCliRankingsResponse({
        data: [row],
        meta: validMeta,
      }, 20)).toThrow('Invalid rankings response')
    }
  })

  it('requires the fixed metadata projection', () => {
    for (const key of Object.keys(validMeta)) {
      const meta: Record<string, unknown> = { ...validMeta }
      delete meta[key]
      expect(() => parseGatewayCliRankingsResponse({ data: [], meta }, 20))
        .toThrow('Invalid rankings response')
    }

    for (const meta of [
      { ...validMeta, as_of: 'not-a-timestamp' },
      { ...validMeta, start_date: '2026-09-25' },
      { ...validMeta, source: '' },
    ]) {
      expect(() => parseGatewayCliRankingsResponse({ data: [], meta }, 20))
        .toThrow('Invalid rankings response')
    }
  })

  it('rejects oversized, sparse, and over-limit-per-day arrays', () => {
    expect(() => parseGatewayCliRankingsResponse({
      data: new Array(3_031).fill(validRow),
      meta: validMeta,
    }, 100)).toThrow('Invalid rankings response')

    expect(() => parseGatewayCliRankingsResponse({
      data: new Array(1),
      meta: validMeta,
    }, 20)).toThrow('Invalid rankings response')

    expect(() => parseGatewayCliRankingsResponse({
      data: new Array(3).fill(validRow),
      meta: validMeta,
    }, 1)).toThrow('Invalid rankings response')
  })

  it('rejects accessors without executing them', () => {
    let reads = 0
    const row = { ...validRow }
    Object.defineProperty(row, 'private', {
      enumerable: true,
      get() {
        reads += 1
        return 'do-not-read'
      },
    })

    expect(() => parseGatewayCliRankingsResponse({
      data: [row],
      meta: validMeta,
    }, 20)).toThrow('Invalid rankings response')
    expect(reads).toBe(0)
  })

  it('rejects proxies without invoking their traps', () => {
    let trapCalls = 0
    const row = new Proxy(validRow, {
      ownKeys() {
        trapCalls += 1
        return Reflect.ownKeys(validRow)
      },
    })

    expect(() => parseGatewayCliRankingsResponse({
      data: [row],
      meta: validMeta,
    }, 20)).toThrow('Invalid rankings response')
    expect(trapCalls).toBe(0)
  })

  it('uses a fixed error that cannot reflect hostile values', () => {
    expect(() => parseGatewayCliRankingsResponse({
      data: [{ ...validRow, model_permaslug: 'private-value'.repeat(100) }],
      meta: validMeta,
    }, 20)).toThrowError(new TypeError('Invalid rankings response'))
  })
})
