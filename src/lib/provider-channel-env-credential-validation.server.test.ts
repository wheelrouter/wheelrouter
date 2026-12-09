import { inspect } from 'node:util'

import { describe, expect, it } from 'vitest'

import {
  resolveProviderChannelSecretReference,
  type ProviderChannelSecretEnvironment,
} from './provider-channel-secret-reference.server'

const reference = 'env:PROVIDER_KEY'
const syntheticSecret = 'synthetic-provider-credential'

function expectInvalidValue(environment: ProviderChannelSecretEnvironment) {
  const result = resolveProviderChannelSecretReference(reference, environment)

  expect(result).toStrictEqual({
    code: 'invalid_value',
    configured: false,
    source: 'env',
  })
  expect(Reflect.ownKeys(result).sort()).toEqual(['code', 'configured', 'source'])
  expect(JSON.stringify(result)).not.toContain(syntheticSecret)
  expect(inspect(result)).not.toContain(syntheticSecret)
}

describe('provider channel env credential validation', () => {
  const controlCodes = [...Array.from({ length: 32 }, (_, code) => code), 127]

  it.each(controlCodes)('rejects embedded ASCII control code %i with invalid_value', (code) => {
    expectInvalidValue({
      PROVIDER_KEY: `${syntheticSecret}${String.fromCharCode(code)}suffix`,
    })
  })

  it.each([
    ['leading newline', `\n${syntheticSecret}`],
    ['trailing newline', `${syntheticSecret}\n`],
    ['leading carriage return', `\r${syntheticSecret}`],
    ['trailing carriage return', `${syntheticSecret}\r`],
    ['leading tab', `\t${syntheticSecret}`],
    ['trailing tab', `${syntheticSecret}\t`],
    ['surrounding CRLF and spaces', ` \r\n${syntheticSecret}\r\n `],
    ['newline only', '\n'],
    ['spaces and newline only', ' \n '],
    ['placeholder with newline', 'xxx\n'],
  ])('rejects %s before trimming or classifying missing/placeholder values', (_, value) => {
    expectInvalidValue({ PROVIDER_KEY: value })
  })

  it.each([
    ['16385 non-space characters', 'a'.repeat(16_385)],
    ['16384 characters plus a leading space', ` ${'a'.repeat(16_384)}`],
    ['16384 characters plus a trailing space', `${'a'.repeat(16_384)} `],
    ['16385 spaces', ' '.repeat(16_385)],
  ])('rejects raw length above 16384: %s', (_, value) => {
    expectInvalidValue({ PROVIDER_KEY: value })
  })

  it('fails closed when an environment property getter throws a raw error', () => {
    expectInvalidValue({
      get PROVIDER_KEY(): string {
        throw new Error(`environment getter exposed ${syntheticSecret}`)
      },
    })
  })

  it('fails closed when an environment proxy get trap throws a raw error', () => {
    const environment = new Proxy<ProviderChannelSecretEnvironment>({}, {
      get() {
        throw new Error(`environment proxy exposed ${syntheticSecret}`)
      },
    })

    expectInvalidValue(environment)
  })

  it('fails closed when an environment proxy has been revoked', () => {
    const { proxy, revoke } = Proxy.revocable<ProviderChannelSecretEnvironment>({}, {})
    revoke()

    expectInvalidValue(proxy)
  })

  it.each([
    ['ordinary surrounding spaces', `  ${syntheticSecret}  `, syntheticSecret],
    ['exactly 16384 raw characters', 'a'.repeat(16_384), 'a'.repeat(16_384)],
    ['exactly 16384 raw characters with padding', ` ${'a'.repeat(16_382)} `, 'a'.repeat(16_382)],
  ])('accepts %s while keeping the resolved secret non-enumerable', (_, rawValue, value) => {
    const result = resolveProviderChannelSecretReference(reference, {
      PROVIDER_KEY: rawValue,
    })

    expect(result.configured).toBe(true)
    if (!result.configured) throw new Error('valid synthetic credential was rejected')
    expect(result.value).toBe(value)
    expect(Object.getOwnPropertyDescriptor(result, 'value')).toEqual({
      configurable: false,
      enumerable: false,
      value,
      writable: false,
    })
    expect(Object.keys(result).sort()).toEqual(['configured', 'source'])
    expect({ ...result }).toEqual({ configured: true, source: 'env' })
    expect(JSON.stringify(result)).toBe('{"configured":true,"source":"env"}')
    expect(inspect(result)).not.toContain(value)
  })

  it.each([
    [undefined, 'missing_value'],
    ['', 'missing_value'],
    ['   ', 'missing_value'],
    ['xxx', 'placeholder_value'],
    ['  XXX  ', 'placeholder_value'],
    ['  sk-live-replace-me-later  ', 'placeholder_value'],
  ])('preserves the existing code for %j', (value, code) => {
    expect(resolveProviderChannelSecretReference(reference, {
      PROVIDER_KEY: value,
    })).toStrictEqual({ code, configured: false, source: 'env' })
  })

  it('preserves missing_value for an absent environment property', () => {
    expect(resolveProviderChannelSecretReference(reference, {})).toStrictEqual({
      code: 'missing_value',
      configured: false,
      source: 'env',
    })
  })
})
