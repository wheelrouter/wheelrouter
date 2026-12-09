import { describe, expect, it } from 'vitest'

import { parseGatewayCliGenerationResponse } from './gateway-cli-generation'

const validData = {
  id: 'gen_123',
  created_at: '2026-09-25T00:00:00.000Z',
  model: 'openai/gpt-4.1-mini',
  provider_name: 'openai',
  total_cost_micro_usd: 456,
  tokens_prompt: 300,
  tokens_completion: 120,
  streamed: false,
  cancelled: false,
  is_byok: true,
  finish_reason: 'stop',
}

describe('parseGatewayCliGenerationResponse', () => {
  it('projects and freezes only safe generation metadata', () => {
    const result = parseGatewayCliGenerationResponse({
      data: {
        ...validData,
        upstream_id: 'upstream_private',
        user_agent: 'private-agent',
        http_referer: 'https://private.example',
        external_user: 'private-user',
        provider_responses: [{ upstream_id: 'private-attempt' }],
        route_attempts: [{ provider: 'private-provider' }],
        routing: { strategy: 'private' },
        internal_metadata: { secret: 'private' },
        arbitrary: 'excluded',
      },
    })

    expect(result).toEqual({ data: validData })
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.data)).toBe(true)
    expect(result.data).not.toHaveProperty('upstream_id')
    expect(result.data).not.toHaveProperty('user_agent')
    expect(result.data).not.toHaveProperty('provider_responses')
    expect(result.data).not.toHaveProperty('routing')
  })

  it('accepts null for every nullable field', () => {
    const result = parseGatewayCliGenerationResponse({
      data: {
        ...validData,
        provider_name: null,
        total_cost_micro_usd: null,
        tokens_prompt: null,
        tokens_completion: null,
        streamed: null,
        cancelled: null,
        is_byok: null,
        finish_reason: null,
      },
    })

    expect(result.data).toMatchObject({
      provider_name: null,
      total_cost_micro_usd: null,
      tokens_prompt: null,
      tokens_completion: null,
      streamed: null,
      cancelled: null,
      is_byok: null,
      finish_reason: null,
    })
  })

  it.each(['id', 'created_at', 'model'] as const)(
    'requires bounded non-empty %s',
    (key) => {
      for (const value of ['', 'x'.repeat(513), null, 1]) {
        expect(() =>
          parseGatewayCliGenerationResponse({
            data: { ...validData, [key]: value },
          }),
        ).toThrow('Invalid generation response')
      }
    },
  )

  it.each(['provider_name', 'finish_reason'] as const)(
    'requires nullable bounded %s',
    (key) => {
      for (const value of ['', 'x'.repeat(513), false]) {
        expect(() =>
          parseGatewayCliGenerationResponse({
            data: { ...validData, [key]: value },
          }),
        ).toThrow('Invalid generation response')
      }
    },
  )

  it.each([
    'total_cost_micro_usd',
    'tokens_prompt',
    'tokens_completion',
  ] as const)('requires nullable nonnegative safe integer %s', (key) => {
    for (const value of [
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      '1',
    ]) {
      expect(() =>
        parseGatewayCliGenerationResponse({
          data: { ...validData, [key]: value },
        }),
      ).toThrow('Invalid generation response')
    }
  })

  it.each(['streamed', 'cancelled', 'is_byok'] as const)(
    'requires nullable boolean %s',
    (key) => {
      for (const value of [0, 'false', undefined]) {
        expect(() =>
          parseGatewayCliGenerationResponse({
            data: { ...validData, [key]: value },
          }),
        ).toThrow('Invalid generation response')
      }
    },
  )

  it('requires every projected field and safely ignores envelope metadata', () => {
    for (const key of Object.keys(validData)) {
      const data: Record<string, unknown> = { ...validData }
      delete data[key]
      expect(() => parseGatewayCliGenerationResponse({ data })).toThrow(
        'Invalid generation response',
      )
    }

    for (const input of [
      null,
      [],
      {},
      { data: null },
    ]) {
      expect(() => parseGatewayCliGenerationResponse(input)).toThrow(
        'Invalid generation response',
      )
    }
    expect(parseGatewayCliGenerationResponse({
      data: validData,
      object: 'generation',
    })).toEqual({ data: validData })
  })

  it('rejects accessors without executing them', () => {
    let reads = 0
    const data = { ...validData }
    Object.defineProperty(data, 'upstream_id', {
      enumerable: true,
      get() {
        reads += 1
        return 'do-not-read'
      },
    })

    expect(() => parseGatewayCliGenerationResponse({ data })).toThrow(
      'Invalid generation response',
    )
    expect(reads).toBe(0)
  })

  it('rejects proxies without invoking their traps', () => {
    let trapCalls = 0
    const data = new Proxy(validData, {
      ownKeys() {
        trapCalls += 1
        return Reflect.ownKeys(validData)
      },
    })

    expect(() => parseGatewayCliGenerationResponse({ data })).toThrow(
      'Invalid generation response',
    )
    expect(trapCalls).toBe(0)
  })

  it('uses a fixed error that cannot reflect hostile values', () => {
    expect(() =>
      parseGatewayCliGenerationResponse({
        data: { ...validData, model: 'private-hostile-value'.repeat(40) },
      }),
    ).toThrowError(new TypeError('Invalid generation response'))
  })
})
