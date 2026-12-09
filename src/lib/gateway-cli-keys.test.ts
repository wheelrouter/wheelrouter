import { describe, expect, it } from 'vitest'

import { parseGatewayCliKeysResponse } from './gateway-cli-keys'

const publicKey = {
  hash: 'public_hash_123',
  name: 'Production key',
  status: 'active',
  disabled: false,
  expires_at: '2027-01-02T03:04:05.000Z',
  is_management_key: true,
}

const envelope = (data: unknown[] = [publicKey]) => ({
  object: 'list',
  data,
  total: data.length,
  has_more: false,
  limit: 50,
  offset: 0,
})

describe('parseGatewayCliKeysResponse', () => {
  it('projects and deeply freezes only public managed-key inventory fields', () => {
    const result = parseGatewayCliKeysResponse(
      envelope([
        {
          ...publicKey,
          plaintext_key: 'sk-agw_never-return',
          id: 'internal-id',
          creator_user_id: 'private-user',
          workspace_id: 'private-workspace',
          usage: 42,
          limit: 100,
          arbitrary: 'private-extra',
        },
      ]),
      10,
    )

    expect(result).toEqual({
      object: 'list',
      data: [publicKey],
      total: 1,
      has_more: false,
      limit: 10,
      offset: 0,
    })
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.data)).toBe(true)
    expect(Object.isFrozen(result.data[0])).toBe(true)
    expect(JSON.stringify(result)).not.toMatch(
      /sk-agw_never-return|internal-id|private-user|private-workspace|private-extra/,
    )
  })

  it('caps output to the requested limit and preserves safe pagination', () => {
    const result = parseGatewayCliKeysResponse(
      {
        ...envelope([
          publicKey,
          { ...publicKey, hash: 'public_hash_456', expires_at: null },
        ]),
        total: 5,
        has_more: false,
        offset: 2,
      },
      1,
    )

    expect(result.data).toHaveLength(1)
    expect(result).toMatchObject({ total: 5, has_more: true, limit: 1, offset: 2 })
  })

  it.each([0, 101, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid requested limit %s',
    (limit) => {
      expect(() => parseGatewayCliKeysResponse(envelope(), limit)).toThrow(
        'Key limit must be an integer from 1 to 100',
      )
    },
  )

  it.each(['active', 'disabled', 'expired'] as const)(
    'accepts %s status',
    (status) => {
      expect(
        parseGatewayCliKeysResponse(envelope([{ ...publicKey, status }]), 10)
          .data[0]?.status,
      ).toBe(status)
    },
  )

  it('requires all projected fields with valid types', () => {
    const invalidItems = [
      { ...publicKey, hash: '' },
      { ...publicKey, name: 'x'.repeat(513) },
      { ...publicKey, status: 'revoked' },
      { ...publicKey, disabled: 0 },
      { ...publicKey, expires_at: 'tomorrow' },
      { ...publicKey, is_management_key: 'yes' },
    ]

    for (const item of invalidItems) {
      expect(() => parseGatewayCliKeysResponse(envelope([item]), 10)).toThrow(
        'Invalid keys response',
      )
    }
  })

  it('validates pagination as safe nonnegative integers and exact booleans', () => {
    for (const patch of [
      { total: -1 },
      { total: Number.MAX_SAFE_INTEGER + 1 },
      { has_more: 0 },
      { limit: 0 },
      { limit: 101 },
      { offset: 1.5 },
    ]) {
      expect(() =>
        parseGatewayCliKeysResponse({ ...envelope(), ...patch }, 10),
      ).toThrow('Invalid keys response')
    }
  })

  it('rejects oversized and sparse arrays', () => {
    expect(() =>
      parseGatewayCliKeysResponse(envelope(new Array(10_001)), 10),
    ).toThrow('Invalid keys response')
    expect(() =>
      parseGatewayCliKeysResponse(envelope(new Array(1)), 10),
    ).toThrow('Invalid keys response')
  })

  it('rejects accessors without executing them', () => {
    let reads = 0
    const key = { ...publicKey }
    Object.defineProperty(key, 'plaintext_key', {
      enumerable: true,
      get() {
        reads += 1
        return 'secret'
      },
    })

    expect(() => parseGatewayCliKeysResponse(envelope([key]), 10)).toThrow(
      'Invalid keys response',
    )
    expect(reads).toBe(0)
  })

  it('rejects proxies without invoking traps', () => {
    let traps = 0
    const key = new Proxy(publicKey, {
      ownKeys() {
        traps += 1
        return Reflect.ownKeys(publicKey)
      },
    })

    expect(() => parseGatewayCliKeysResponse(envelope([key]), 10)).toThrow(
      'Invalid keys response',
    )
    expect(traps).toBe(0)
  })

  it('uses a fixed error that cannot reflect hostile values', () => {
    const secret = 'plaintext-secret-never-reflect'
    expect(() =>
      parseGatewayCliKeysResponse(
        envelope([{ ...publicKey, status: secret }]),
        10,
      ),
    ).toThrowError(new TypeError('Invalid keys response'))
  })
})
