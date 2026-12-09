import { describe, expect, it } from 'vitest'

import {
  createByokKeyHint,
  formatByokKeyLabel,
  normalizeByokKeyHint,
  readByokEncryptionSecret,
  readProviderKey,
} from './byok-security'

describe('BYOK key hints', () => {
  it('does not disclose the shortest accepted provider key', () => {
    const providerKey = 'abcdefghijkl'
    const hint = createByokKeyHint(providerKey)
    const label = formatByokKeyLabel(hint)

    expect(hint).toEqual({ keyLast4: 'ijkl', keyPrefix: 'abc' })
    expect(label).toBe('abc...ijkl')
    expect(label).not.toContain(providerKey)
    expect(label.replace('...', '')).not.toBe(providerKey)
    expect(hint.keyPrefix.length + hint.keyLast4.length).toBeLessThan(
      providerKey.length,
    )
    expect(JSON.stringify({ label })).not.toContain(providerKey)
  })

  it('narrows prefixes persisted by older releases', () => {
    const hint = normalizeByokKeyHint({
      keyLast4: 'ijkl',
      keyPrefix: 'abcdefgh',
    })

    expect(hint).toEqual({ keyLast4: 'ijkl', keyPrefix: 'abc' })
    expect(formatByokKeyLabel(hint)).toBe('abc...ijkl')
  })

  it('bounds provider key input before encryption', () => {
    expect(readProviderKey('abcdefghijk')).toBeNull()
    expect(readProviderKey('abcdefghijkl')).toBe('abcdefghijkl')
    expect(readProviderKey('x'.repeat(4096))).toHaveLength(4096)
    expect(readProviderKey('x'.repeat(4097))).toBeNull()
  })
})

describe('BYOK encryption secret', () => {
  it('rejects the predictable fallback in production', () => {
    expect(() =>
      readByokEncryptionSecret({
        NODE_ENV: 'production',
      }),
    ).toThrow('BYOK_ENCRYPTION_KEY or BETTER_AUTH_SECRET is required')
    expect(() =>
      readByokEncryptionSecret({
        BETTER_AUTH_SECRET: '  ',
        BYOK_ENCRYPTION_KEY: '   ',
        NODE_ENV: 'production',
      }),
    ).toThrow('BYOK_ENCRYPTION_KEY or BETTER_AUTH_SECRET is required')
  })

  it('uses the dedicated production secret', () => {
    expect(
      readByokEncryptionSecret({
        BYOK_ENCRYPTION_KEY: '  dedicated-secret  ',
        NODE_ENV: 'production',
      }),
    ).toBe('  dedicated-secret  ')
  })

  it('keeps existing production credentials decryptable during migration', () => {
    expect(
      readByokEncryptionSecret({
        BETTER_AUTH_SECRET: '  legacy-auth-secret  ',
        NODE_ENV: 'production',
      }),
    ).toBe('  legacy-auth-secret  ')
  })

  it('keeps development fallbacks available', () => {
    expect(
      readByokEncryptionSecret({
        BETTER_AUTH_SECRET: '  development-auth-secret  ',
        NODE_ENV: 'development',
      }),
    ).toBe('  development-auth-secret  ')
    expect(readByokEncryptionSecret({ NODE_ENV: 'test' })).toBe(
      'local-development-secret',
    )
  })
})
