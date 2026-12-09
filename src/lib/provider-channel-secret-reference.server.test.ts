import { inspect } from 'node:util'

import { describe, expect, it } from 'vitest'

import { resolveProviderChannelSecretReference } from './provider-channel-secret-reference.server'

describe('provider channel secret reference resolver', () => {
  it('resolves an injected environment value without reading process.env', () => {
    const original = process.env.PROVIDER_CHANNEL_TEST_KEY
    process.env.PROVIDER_CHANNEL_TEST_KEY = 'wrong-real-process-value'
    try {
      const result = resolveProviderChannelSecretReference(
        'env:PROVIDER_CHANNEL_TEST_KEY',
        { PROVIDER_CHANNEL_TEST_KEY: '  injected-secret-value  ' },
      )
      expect(result).toMatchObject({ configured: true, source: 'env' })
      expect(result.configured && result.value).toBe('injected-secret-value')
    } finally {
      if (original === undefined) delete process.env.PROVIDER_CHANNEL_TEST_KEY
      else process.env.PROVIDER_CHANNEL_TEST_KEY = original
    }
  })

  it('keeps a resolved value out of serialization, spreads, and default inspection', () => {
    const secret = 'sk-provider-super-secret'
    const result = resolveProviderChannelSecretReference('env:PROVIDER_KEY', {
      PROVIDER_KEY: secret,
    })
    expect(result.configured && result.value).toBe(secret)
    expect(JSON.stringify(result)).not.toContain(secret)
    expect({ ...result }).not.toHaveProperty('value')
    expect(inspect(result)).not.toContain(secret)
    expect(Object.keys(result)).toEqual(['configured', 'source'])
  })

  it.each([
    [undefined, 'missing_value'],
    ['', 'missing_value'],
    ['   ', 'missing_value'],
    ['xxx', 'placeholder_value'],
    ['XXX', 'placeholder_value'],
    ['sk-live-replace-me-later', 'placeholder_value'],
  ] as const)('fails closed for unavailable env value %j', (value, code) => {
    expect(resolveProviderChannelSecretReference('env:PROVIDER_KEY', {
      PROVIDER_KEY: value,
    })).toEqual({ code, configured: false, source: 'env' })
  })

  it('reports secret-store references as unavailable without resolving them', () => {
    expect(resolveProviderChannelSecretReference(
      'secret/providers/openai/primary',
      {},
    )).toEqual({
      code: 'secret_store_unavailable',
      configured: false,
      source: 'secret-store',
    })
  })

  it.each([
    null,
    '',
    'PROVIDER_KEY',
    'env:lowercase',
    'env:',
    'secret/',
    'secret/../provider',
    'secret/provider/../primary',
    'secret/provider//primary',
    'vault:provider-key',
  ])('rejects malformed reference %j with a stable safe code', (reference) => {
    const result = resolveProviderChannelSecretReference(reference, {})
    if (result.configured) throw new Error('malformed reference unexpectedly resolved')
    expect(result.code).toBe('invalid_reference')
    expect(Object.keys(result).sort()).toEqual(['code', 'configured', 'source'])
  })
})
