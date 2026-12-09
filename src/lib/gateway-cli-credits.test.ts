import { describe, expect, it } from 'vitest'

import { parseGatewayCliCreditsResponse } from './gateway-cli-credits'

const validData = {
  currency: 'USD',
  balance_micro_usd: 12_000_000,
  total_credits_micro_usd: 20_000_000,
  total_usage_micro_usd: 8_000_000,
  is_low_balance: false,
  low_balance_alert_micro_usd: 5_000_000,
  auto_top_up_enabled: true,
  auto_top_up_amount_micro_usd: 10_000_000,
  top_up_required_to_threshold_micro_usd: 0,
}

describe('parseGatewayCliCreditsResponse', () => {
  it('projects and freezes only the safe USD credit summary', () => {
    const result = parseGatewayCliCreditsResponse({
      data: {
        ...validData,
        customer: { id: 'cus_private' },
        payment_method: { id: 'pm_private' },
        card: { last4: '4242' },
        ledger: [{ id: 'entry_private' }],
        arbitrary: 'excluded',
      },
    })

    expect(result).toEqual({ data: validData })
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.data)).toBe(true)
    expect(result.data).not.toHaveProperty('customer')
    expect(result.data).not.toHaveProperty('payment_method')
    expect(result.data).not.toHaveProperty('card')
    expect(result.data).not.toHaveProperty('ledger')
  })

  it.each([
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
    '1',
    null,
  ])('rejects invalid monetary value %s', (value) => {
    expect(() =>
      parseGatewayCliCreditsResponse({
        data: { ...validData, balance_micro_usd: value },
      }),
    ).toThrow('Invalid credits response')
  })

  it('requires USD and exact booleans', () => {
    expect(() =>
      parseGatewayCliCreditsResponse({
        data: { ...validData, currency: 'EUR' },
      }),
    ).toThrow('Invalid credits response')
    expect(() =>
      parseGatewayCliCreditsResponse({
        data: { ...validData, is_low_balance: 0 },
      }),
    ).toThrow('Invalid credits response')
    expect(() =>
      parseGatewayCliCreditsResponse({
        data: { ...validData, auto_top_up_enabled: 'true' },
      }),
    ).toThrow('Invalid credits response')
  })

  it('requires every projected field', () => {
    for (const key of Object.keys(validData)) {
      const data: Record<string, unknown> = { ...validData }
      delete data[key]
      expect(() => parseGatewayCliCreditsResponse({ data })).toThrow(
        'Invalid credits response',
      )
    }
  })

  it('requires an exact top-level data object', () => {
    for (const input of [
      null,
      [],
      {},
      { data: null },
      { data: validData, object: 'credits' },
    ]) {
      expect(() => parseGatewayCliCreditsResponse(input)).toThrow(
        'Invalid credits response',
      )
    }
  })

  it('rejects accessors without executing them', () => {
    let reads = 0
    const data = { ...validData }
    Object.defineProperty(data, 'customer', {
      enumerable: true,
      get() {
        reads += 1
        return 'do-not-read'
      },
    })

    expect(() => parseGatewayCliCreditsResponse({ data })).toThrow(
      'Invalid credits response',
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

    expect(() => parseGatewayCliCreditsResponse({ data })).toThrow(
      'Invalid credits response',
    )
    expect(trapCalls).toBe(0)
  })

  it('uses a fixed error that cannot reflect hostile values', () => {
    const secret = 'customer-secret-value'
    expect(() =>
      parseGatewayCliCreditsResponse({
        data: { ...validData, currency: secret },
      }),
    ).toThrowError(new TypeError('Invalid credits response'))
  })
})
