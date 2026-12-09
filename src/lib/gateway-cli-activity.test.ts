import { describe, expect, it } from 'vitest'

import { parseGatewayCliActivityResponse } from './gateway-cli-activity'

const validRow = {
  byok_usage_inference: 0,
  unknown_cost_requests: 0,
  unknown_byok_cost_requests: 0,
  completion_tokens: 12,
  date: '2026-09-24',
  model: 'openai/gpt-4.1-mini',
  prompt_tokens: 8,
  provider_name: 'OpenAI',
  reasoning_tokens: 0,
  requests: 2,
  usage: 0.000004,
}

describe('parseGatewayCliActivityResponse', () => {
  it('returns a deeply frozen fixed projection without sensitive fields', () => {
    const result = parseGatewayCliActivityResponse({
      data: [{
        ...validRow,
        endpoint_id: '/v1/chat/completions:private',
        model_permaslug: 'private/model',
        user_id: 'private-user',
        prompt: 'private prompt',
        completion: 'private completion',
        raw_error: 'private error',
      }],
      identity: 'private-envelope-value',
    }, 10)

    expect(result).toEqual({ object: 'list', data: [validRow] })
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.data)).toBe(true)
    expect(Object.isFrozen(result.data[0])).toBe(true)
    expect(JSON.stringify(result)).not.toMatch(
      /endpoint_id|model_permaslug|private|"prompt"|"completion"|raw_error/,
    )
  })

  it('caps output at the requested limit while validating every row', () => {
    const rows = Array.from({ length: 4 }, (_, index) => ({
      ...validRow,
      model: `model-${index}`,
    }))

    expect(parseGatewayCliActivityResponse({ data: rows }, 2).data).toEqual(
      rows.slice(0, 2),
    )

    expect(() => parseGatewayCliActivityResponse({
      data: [...rows, { ...validRow, requests: -1 }],
    }, 2)).toThrow('Invalid activity response')
  })

  it.each([0, 101, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid requested limit %s',
    (limit) => {
      expect(() => parseGatewayCliActivityResponse({ data: [] }, limit)).toThrow(
        'Activity limit must be an integer from 1 to 100',
      )
    },
  )

  it.each(['model', 'provider_name'] as const)(
    'requires bounded non-empty %s',
    (key) => {
      for (const value of ['', 'x'.repeat(513), null, 1]) {
        expect(() => parseGatewayCliActivityResponse({
          data: [{ ...validRow, [key]: value }],
        }, 1)).toThrow('Invalid activity response')
      }
    },
  )

  it('requires a real YYYY-MM-DD UTC date', () => {
    for (const value of ['2026-02-30', '2026-9-24', '', null, 1]) {
      expect(() => parseGatewayCliActivityResponse({
        data: [{ ...validRow, date: value }],
      }, 1)).toThrow('Invalid activity response')
    }
  })

  it.each([
    'requests',
    'prompt_tokens',
    'completion_tokens',
    'reasoning_tokens',
    'unknown_cost_requests',
    'unknown_byok_cost_requests',
  ] as const)('requires nonnegative safe integer %s', (key) => {
    for (const value of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '1']) {
      expect(() => parseGatewayCliActivityResponse({
        data: [{ ...validRow, [key]: value }],
      }, 1)).toThrow('Invalid activity response')
    }
  })

  it.each(['usage', 'byok_usage_inference'] as const)(
    'requires finite nonnegative number or null for %s',
    (key) => {
      expect(parseGatewayCliActivityResponse({
        data: [{ ...validRow, [key]: null }],
      }, 1).data[0]?.[key]).toBeNull()

      for (const value of [-1, Number.NaN, Number.POSITIVE_INFINITY, '1']) {
        expect(() => parseGatewayCliActivityResponse({
          data: [{ ...validRow, [key]: value }],
        }, 1)).toThrow('Invalid activity response')
      }
    },
  )

  it('rejects malformed envelopes, oversized responses, and sparse arrays', () => {
    for (const input of [null, [], {}, { data: null }, { data: {} }]) {
      expect(() => parseGatewayCliActivityResponse(input, 1)).toThrow(
        'Invalid activity response',
      )
    }

    expect(() => parseGatewayCliActivityResponse({
      data: new Array(10_001).fill(validRow),
    }, 1)).toThrow('Invalid activity response')

    const sparse = new Array(1)
    expect(() => parseGatewayCliActivityResponse({ data: sparse }, 1)).toThrow(
      'Invalid activity response',
    )
  })

  it('rejects accessors without executing them', () => {
    let reads = 0
    const row = { ...validRow }
    Object.defineProperty(row, 'identity', {
      enumerable: true,
      get() {
        reads += 1
        return 'private'
      },
    })

    expect(() => parseGatewayCliActivityResponse({ data: [row] }, 1)).toThrow(
      'Invalid activity response',
    )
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

    expect(() => parseGatewayCliActivityResponse({ data: [row] }, 1)).toThrow(
      'Invalid activity response',
    )
    expect(trapCalls).toBe(0)
  })

  it('uses a fixed error that cannot reflect hostile values', () => {
    expect(() => parseGatewayCliActivityResponse({
      data: [{ ...validRow, model: 'private-hostile-value'.repeat(40) }],
    }, 1)).toThrowError(new TypeError('Invalid activity response'))
  })
})
