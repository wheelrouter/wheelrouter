import { inspect } from 'node:util'

import { describe, expect, it } from 'vitest'

import {
  loadProviderChannelSecretEnvironment,
  PROVIDER_CHANNEL_SECRET_ENVIRONMENT_LIMIT,
} from './provider-channel-secret-environment.server'

describe('provider channel secret environment loader', () => {
  it('reads only valid env references from the private reference map', () => {
    const reads: string[] = []
    const source = new Proxy({
      OPENAI_CHANNEL_KEY: 'openai-secret',
      SECONDARY_CHANNEL_KEY: 'secondary-secret',
    }, {
      get(target, property, receiver) {
        reads.push(String(property))
        return Reflect.get(target, property, receiver)
      },
    })
    const references = hiddenReferences({
      'openai-primary': 'env:OPENAI_CHANNEL_KEY',
      'openai-secondary': 'env:SECONDARY_CHANNEL_KEY',
      duplicate: 'env:OPENAI_CHANNEL_KEY',
      malformed: 'env:lowercase',
      raw: 'sk-raw-secret',
      stored: 'secret/providers/openai/primary',
    })

    const environment = loadProviderChannelSecretEnvironment(references, source)

    expect(reads).toEqual(['OPENAI_CHANNEL_KEY', 'SECONDARY_CHANNEL_KEY'])
    expect(environment.OPENAI_CHANNEL_KEY).toBe('openai-secret')
    expect(environment.SECONDARY_CHANNEL_KEY).toBe('secondary-secret')
    expect(environment.lowercase).toBeUndefined()
  })

  it('keeps loaded values immutable and out of enumeration and serialization', () => {
    const secret = 'sk-provider-super-secret'
    const environment = loadProviderChannelSecretEnvironment(
      hiddenReferences({ primary: 'env:PRIVATE_CHANNEL_KEY' }),
      { PRIVATE_CHANNEL_KEY: secret },
    )

    expect(environment.PRIVATE_CHANNEL_KEY).toBe(secret)
    expect(Object.keys(environment)).toEqual([])
    expect({ ...environment }).toEqual({})
    expect(JSON.stringify(environment)).toBe('{}')
    expect(inspect(environment)).not.toContain(secret)
    expect(Object.isFrozen(environment)).toBe(true)
    expect(Object.getOwnPropertyDescriptor(environment, 'PRIVATE_CHANNEL_KEY')).toMatchObject({
      configurable: false,
      enumerable: false,
      writable: false,
    })
  })

  it('does not invoke reference getters or derive environment names from secret-store references', () => {
    let referenceGetterCalls = 0
    const references = Object.create(null) as Record<string, string>
    Object.defineProperty(references, 'getter-channel', {
      enumerable: false,
      get() {
        referenceGetterCalls += 1
        return 'env:SHOULD_NOT_BE_READ'
      },
    })
    Object.defineProperty(references, 'secret-channel', {
      enumerable: false,
      value: 'secret/ENV_LOOKALIKE',
    })
    const reads: string[] = []
    const source = new Proxy({}, {
      get(_target, property) {
        reads.push(String(property))
        return 'unexpected-secret'
      },
    })

    const environment = loadProviderChannelSecretEnvironment(references, source)

    expect(referenceGetterCalls).toBe(0)
    expect(reads).toEqual([])
    expect(environment.SHOULD_NOT_BE_READ).toBeUndefined()
    expect(environment.ENV_LOOKALIKE).toBeUndefined()
  })

  it('rejects over-limit maps before reading the environment source', () => {
    const references = hiddenReferences(Object.fromEntries(
      Array.from(
        { length: PROVIDER_CHANNEL_SECRET_ENVIRONMENT_LIMIT + 1 },
        (_, index) => [`channel-${index}`, `env:CHANNEL_KEY_${index}`],
      ),
    ))
    let reads = 0
    const source = new Proxy({}, {
      get() {
        reads += 1
        return 'secret'
      },
    })

    const environment = loadProviderChannelSecretEnvironment(references, source)

    expect(reads).toBe(0)
    expect(Object.getOwnPropertyNames(environment)).toEqual([])
    expect(Object.isFrozen(environment)).toBe(true)
  })

  it('omits missing values and suppresses source errors without exposing them', () => {
    const secretInError = 'sk-secret-in-source-error'
    const references = hiddenReferences({
      missing: 'env:MISSING_KEY',
      throwing: 'env:THROWING_KEY',
    })
    const source = new Proxy({} as Record<string, string | undefined>, {
      get(_target, property) {
        if (property === 'THROWING_KEY') throw new Error(secretInError)
        return undefined
      },
    })

    expect(() => loadProviderChannelSecretEnvironment(references, source)).not.toThrow()
    const environment = loadProviderChannelSecretEnvironment(references, source)
    expect(JSON.stringify(environment)).not.toContain(secretInError)
    expect(Object.getOwnPropertyNames(environment)).toEqual([])
  })

  it('uses process.env only when no source is injected', () => {
    const name = 'PROVIDER_CHANNEL_SECRET_ENVIRONMENT_TEST_KEY'
    const original = process.env[name]
    process.env[name] = 'ambient-test-secret'
    try {
      const environment = loadProviderChannelSecretEnvironment(
        hiddenReferences({ primary: `env:${name}` }),
      )
      expect(environment[name]).toBe('ambient-test-secret')
    } finally {
      if (original === undefined) delete process.env[name]
      else process.env[name] = original
    }
  })
})

function hiddenReferences(
  values: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  const references = Object.create(null) as Record<string, string>
  for (const [id, reference] of Object.entries(values)) {
    Object.defineProperty(references, id, {
      configurable: false,
      enumerable: false,
      value: reference,
      writable: false,
    })
  }
  return Object.freeze(references)
}
