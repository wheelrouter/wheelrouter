import { describe, expect, it } from 'vitest'

import {
  parseProviderChannelSecretReference,
  PROVIDER_CHANNEL_SECRET_REFERENCE_MAX_LENGTH,
} from './provider-channel-secret-reference-parser'

describe('parseProviderChannelSecretReference', () => {
  it('parses an exact environment reference without retaining the raw input', () => {
    const parsed = parseProviderChannelSecretReference('env:PROVIDER_KEY_1')

    expect(parsed).toEqual({ envName: 'PROVIDER_KEY_1', source: 'env' })
    expect(Object.isFrozen(parsed)).toBe(true)
    expect(Object.keys(parsed ?? {})).toEqual(['envName', 'source'])
  })

  it('accepts the maximum environment name length', () => {
    const envName = `A${'Z'.repeat(127)}`

    expect(parseProviderChannelSecretReference(`env:${envName}`)).toEqual({
      envName,
      source: 'env',
    })
  })

  it('parses an exact secret-store reference into its path', () => {
    const parsed = parseProviderChannelSecretReference(
      'secret/providers/openai/primary-key.v1',
    )

    expect(parsed).toEqual({
      source: 'secret-store',
      storePath: 'providers/openai/primary-key.v1',
    })
    expect(Object.isFrozen(parsed)).toBe(true)
    expect(Object.keys(parsed ?? {})).toEqual(['source', 'storePath'])
  })

  it('accepts a reference at the total length limit', () => {
    const storePath = `${'a'.repeat(64)}/${'b'.repeat(64)}/${'c'.repeat(22)}`
    const reference = `secret/${storePath}`

    expect(reference).toHaveLength(PROVIDER_CHANNEL_SECRET_REFERENCE_MAX_LENGTH)
    expect(parseProviderChannelSecretReference(reference)).toEqual({
      source: 'secret-store',
      storePath,
    })
  })

  it.each([
    undefined,
    null,
    42,
    '',
    'sk-raw-provider-key',
    'PROVIDER_KEY',
    ' env:PROVIDER_KEY',
    'env:PROVIDER_KEY ',
    'env:',
    'env:lowercase',
    'env:1PROVIDER_KEY',
    `env:A${'Z'.repeat(128)}`,
    'env:PROVIDER\u0000KEY',
    'env:PROVIDER\nKEY',
    'secret/',
    'secret//provider',
    'secret/provider//key',
    'secret/provider/',
    'secret/./provider',
    'secret/../provider',
    'secret/provider/../key',
    'secret/provider\\..\\key',
    'secret/provider/%2e%2e/key',
    'secret/provider key',
    'secret/provider\u007f/key',
    `secret/${'a'.repeat(65)}`,
    `secret/${'a'.repeat(64)}/${'b'.repeat(64)}/${'c'.repeat(23)}`,
  ])('rejects invalid input without throwing: %j', input => {
    expect(parseProviderChannelSecretReference(input)).toBeNull()
  })
})
