import { describe, expect, it, vi } from 'vitest'

import { parseProviderChannelSecretBindingMap } from './provider-channel-cloudflare-secret-store-config'

describe('Provider Channel Cloudflare secret binding config', () => {
  it('parses exact secret-store path suffixes and binding names', () => {
    const parsed = parseProviderChannelSecretBindingMap(JSON.stringify({
      'providers/anthropic/primary': 'ANTHROPIC_PRIMARY_SECRET',
      'providers/openai/backup': 'OPENAI_BACKUP_2',
    }))

    expect(parsed).not.toBeNull()
    expect([...parsed ?? []]).toEqual([
      ['providers/anthropic/primary', 'ANTHROPIC_PRIMARY_SECRET'],
      ['providers/openai/backup', 'OPENAI_BACKUP_2'],
    ])
    expect(parsed?.get('providers/openai')).toBeUndefined()
  })

  it.each([
    undefined,
    null,
    1,
    '',
    '   ',
    '{}',
    '[]',
    '{"providers/openai":"SAFE"} trailing',
    '{"providers/openai":1}',
    '{"providers/openai":null}',
    '{"providers/openai":{"binding":"SAFE"}}',
    '{"providers/openai":["SAFE"]}',
    '{"secret/providers/openai":"SAFE"}',
    '{"providers/../admin":"SAFE"}',
    '{"providers//openai":"SAFE"}',
    '{"/providers/openai":"SAFE"}',
    '{"providers/openai":"lowercase"}',
    '{"providers/openai":"UNSAFE-NAME"}',
  ])('rejects non-object, empty, nested, trailing, or unsafe input %#', (input) => {
    expect(parseProviderChannelSecretBindingMap(input)).toBeNull()
  })

  it('rejects duplicate paths after JSON escape decoding', () => {
    expect(parseProviderChannelSecretBindingMap(
      '{"providers/openai":"SAFE","providers\\u002fopenai":"OTHER"}',
    )).toBeNull()
  })

  it('rejects one binding ambiguously mapped to multiple secret paths', () => {
    expect(parseProviderChannelSecretBindingMap(
      '{"providers/openai/primary":"SHARED_SECRET","providers/anthropic/primary":"SHARED_SECRET"}',
    )).toBeNull()
    expect(parseProviderChannelSecretBindingMap(
      '{"providers/openai/primary":"SHARED_SECRET","providers/anthropic/primary":"SHARED\\u005fSECRET"}',
    )).toBeNull()
  })

  it('accepts at most 64 entries', () => {
    const config = (count: number) => JSON.stringify(Object.fromEntries(
      Array.from({ length: count }, (_, index) => [
        `providers/key-${index}`,
        `SECRET_${index}`,
      ]),
    ))

    expect(parseProviderChannelSecretBindingMap(config(64))?.size).toBe(64)
    expect(parseProviderChannelSecretBindingMap(config(65))).toBeNull()
  })

  it('rejects config strings longer than 32768 characters', () => {
    const oversized = `{"${'a'.repeat(32_768)}":"SAFE"}`
    expect(parseProviderChannelSecretBindingMap(oversized)).toBeNull()
  })

  it('returns an immutable map implementation', () => {
    const parsed = parseProviderChannelSecretBindingMap(
      '{"providers/openai":"OPENAI_SECRET"}',
    )

    expect(parsed).not.toBeNull()
    expect(Object.isFrozen(parsed)).toBe(true)
    expect('set' in (parsed ?? {})).toBe(false)
    expect(() => {
      Object.defineProperty(parsed, 'set', { value: vi.fn() })
    }).toThrow()
    expect(parsed?.get('providers/openai')).toBe('OPENAI_SECRET')
  })

  it('rejects hostile objects without reading or enumerating them', () => {
    const get = vi.fn(() => { throw new Error('must not read') })
    const ownKeys = vi.fn(() => { throw new Error('must not enumerate') })
    const input = new Proxy({}, { get, ownKeys })

    expect(parseProviderChannelSecretBindingMap(input)).toBeNull()
    expect(get).not.toHaveBeenCalled()
    expect(ownKeys).not.toHaveBeenCalled()
  })
})
