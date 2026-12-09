import { describe, expect, it } from 'vitest'

import { parseGatewayCliCurrentKeyResponse } from './gateway-cli-current-key'

function validResponse() {
  return {
    object: 'key',
    name: 'Production key',
    status: 'active',
    disabled: false,
    expires_at: '2027-01-02T03:04:05.000Z',
    last_used_at: null,
    can_manage_keys: true,
    is_free_tier: false,
    include_byok_in_limit: true,
    model_count: 12,
    limit_micro_usd: 5_000_000,
    limit_remaining_micro_usd: 4_000_000,
    limit_exhausted: false,
    limit_reset: 'monthly',
    credits: { balance_micro_usd: 9_000_000, secret: 'omit-me' },
    rate_limit: {
      requests_per_minute: 60,
      remaining: 59,
      reset_seconds: 30,
      internal: 'omit-me',
    },
    quota: {
      daily_request_limit: 1_000,
      daily_requests_used: 12,
      daily_requests_remaining: 988,
      monthly_cost_limit_micro_usd: 50_000_000,
      monthly_cost_used_micro_usd: 2_000_000,
      monthly_cost_remaining_micro_usd: 48_000_000,
      unknown_cost_requests: 0,
      known_monthly_cost_used_micro_usd: 2_000_000,
    },
    data: { creator_user_id: 'user-secret', key_prefix: 'sk-secret' },
    creator_user_id: 'user-secret',
    allowed_models: ['private/model'],
    usage_breakdown: { prompts: ['secret prompt'] },
    key: 'sk-plaintext',
    prefix: 'sk-',
    key_prefix: 'sk-secret',
    last_four: '1234',
    arbitrary: 'omit-me',
  }
}

describe('parseGatewayCliCurrentKeyResponse', () => {
  it('returns only the fixed safe current-key projection', () => {
    expect(parseGatewayCliCurrentKeyResponse(validResponse())).toEqual({
      object: 'key',
      name: 'Production key',
      status: 'active',
      disabled: false,
      expires_at: '2027-01-02T03:04:05.000Z',
      last_used_at: null,
      can_manage_keys: true,
      is_free_tier: false,
      include_byok_in_limit: true,
      model_count: 12,
      limit_micro_usd: 5_000_000,
      limit_remaining_micro_usd: 4_000_000,
      limit_exhausted: false,
      limit_reset: 'monthly',
      credits: { balance_micro_usd: 9_000_000 },
      rate_limit: {
        requests_per_minute: 60,
        remaining: 59,
        reset_seconds: 30,
      },
      quota: {
        daily_request_limit: 1_000,
        daily_requests_used: 12,
        daily_requests_remaining: 988,
        monthly_cost_limit_micro_usd: 50_000_000,
        monthly_cost_used_micro_usd: 2_000_000,
        monthly_cost_remaining_micro_usd: 48_000_000,
        unknown_cost_requests: 0,
      },
    })
  })

  it('accepts nullable timestamps, spend limits, and quota controls', () => {
    const input = validResponse()
    Reflect.set(input, 'expires_at', null)
    Reflect.set(input, 'last_used_at', '2026-09-24T10:30:00+08:00')
    Reflect.set(input, 'limit_micro_usd', null)
    Reflect.set(input, 'limit_remaining_micro_usd', null)
    Reflect.set(input.quota, 'daily_request_limit', null)
    Reflect.set(input.quota, 'daily_requests_remaining', null)
    Reflect.set(input.quota, 'monthly_cost_limit_micro_usd', null)
    Reflect.set(input.quota, 'monthly_cost_used_micro_usd', null)
    Reflect.set(input.quota, 'monthly_cost_remaining_micro_usd', null)

    expect(parseGatewayCliCurrentKeyResponse(input)).toMatchObject({
      expires_at: null,
      last_used_at: '2026-09-24T10:30:00+08:00',
      limit_micro_usd: null,
      limit_remaining_micro_usd: null,
      quota: {
        daily_request_limit: null,
        daily_requests_remaining: null,
        monthly_cost_limit_micro_usd: null,
        monthly_cost_used_micro_usd: null,
        monthly_cost_remaining_micro_usd: null,
      },
    })
  })

  it.each(['active', 'disabled', 'expired'] as const)(
    'accepts the %s status',
    (status) => {
      const input = validResponse()
      input.status = status
      expect(parseGatewayCliCurrentKeyResponse(input).status).toBe(status)
    },
  )

  it.each(['daily', 'weekly', 'monthly'] as const)(
    'accepts the %s reset interval',
    (limitReset) => {
      const input = validResponse()
      input.limit_reset = limitReset
      expect(parseGatewayCliCurrentKeyResponse(input).limit_reset).toBe(
        limitReset,
      )
    },
  )

  it('deep-freezes the projection', () => {
    const parsed = parseGatewayCliCurrentKeyResponse(validResponse())
    expect(Object.isFrozen(parsed)).toBe(true)
    expect(Object.isFrozen(parsed.credits)).toBe(true)
    expect(Object.isFrozen(parsed.rate_limit)).toBe(true)
    expect(Object.isFrozen(parsed.quota)).toBe(true)
  })

  it.each([
    undefined,
    null,
    [],
    new Date(),
    Object.create({ object: 'key' }),
  ])('rejects non-plain response input %#', (input) => {
    expect(() => parseGatewayCliCurrentKeyResponse(input)).toThrowError(
      'Invalid current key response',
    )
  })

  it('rejects proxies at every object boundary', () => {
    const topLevel = new Proxy(validResponse(), {})
    expect(() => parseGatewayCliCurrentKeyResponse(topLevel)).toThrowError(
      'Invalid current key response',
    )

    for (const field of ['credits', 'rate_limit', 'quota'] as const) {
      const input = validResponse()
      Reflect.set(input, field, new Proxy(input[field], {}))
      expect(() => parseGatewayCliCurrentKeyResponse(input)).toThrowError(
        'Invalid current key response',
      )
    }
  })

  it('rejects accessors without invoking them', () => {
    let invoked = false
    const input = validResponse()
    Object.defineProperty(input, 'arbitrary', {
      enumerable: true,
      get() {
        invoked = true
        return 'secret'
      },
    })

    expect(() => parseGatewayCliCurrentKeyResponse(input)).toThrowError(
      'Invalid current key response',
    )
    expect(invoked).toBe(false)
  })

  it('rejects symbol accessors without invoking them', () => {
    let invoked = false
    const input = validResponse()
    Object.defineProperty(input, Symbol('secret'), {
      get() {
        invoked = true
        return 'secret'
      },
    })

    expect(() => parseGatewayCliCurrentKeyResponse(input)).toThrowError(
      'Invalid current key response',
    )
    expect(invoked).toBe(false)
  })

  it.each([
    ['object', 'list'],
    ['name', ''],
    ['name', 'x'.repeat(513)],
    ['status', 'revoked'],
    ['disabled', 0],
    ['expires_at', '2026-02-30T12:00:00Z'],
    ['last_used_at', 'yesterday'],
    ['can_manage_keys', 'true'],
    ['is_free_tier', 1],
    ['include_byok_in_limit', null],
    ['model_count', -1],
    ['limit_micro_usd', Number.MAX_SAFE_INTEGER + 1],
    ['limit_remaining_micro_usd', -1],
    ['limit_exhausted', 'false'],
    ['limit_reset', null],
  ])('rejects an invalid %s field', (field, value) => {
    const input = validResponse()
    Reflect.set(input, field, value)
    expect(() => parseGatewayCliCurrentKeyResponse(input)).toThrowError(
      'Invalid current key response',
    )
  })

  it.each([
    ['credits', 'balance_micro_usd'],
    ['rate_limit', 'requests_per_minute'],
    ['rate_limit', 'remaining'],
    ['rate_limit', 'reset_seconds'],
    ['quota', 'daily_request_limit'],
    ['quota', 'daily_requests_used'],
    ['quota', 'daily_requests_remaining'],
    ['quota', 'monthly_cost_limit_micro_usd'],
    ['quota', 'monthly_cost_used_micro_usd'],
    ['quota', 'monthly_cost_remaining_micro_usd'],
    ['quota', 'unknown_cost_requests'],
  ] as const)('rejects unsafe %s.%s numbers', (section, field) => {
    const input = validResponse()
    Reflect.set(input[section], field, Number.POSITIVE_INFINITY)
    expect(() => parseGatewayCliCurrentKeyResponse(input)).toThrowError(
      'Invalid current key response',
    )
  })

  it('rejects missing required fields with the fixed error', () => {
    const input = validResponse()
    Reflect.deleteProperty(input, 'model_count')
    expect(() => parseGatewayCliCurrentKeyResponse(input)).toThrowError(
      'Invalid current key response',
    )
  })
})
