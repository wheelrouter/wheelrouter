import { describe, expect, it, vi } from 'vitest'

import { createCloudflareProviderChannelSecretStoreReader } from './provider-channel-cloudflare-secret-store.server'

const config = JSON.stringify({
  'providers/openai/primary': 'OPENAI_PRIMARY_SECRET',
})

function environment(get: () => unknown = () => 'provider-secret') {
  return {
    OPENAI_PRIMARY_SECRET: Object.defineProperty({}, 'get', {
      value: get,
    }),
    PROVIDER_CHANNEL_SECRET_BINDINGS: config,
  }
}

describe('Cloudflare Provider Channel secret-store adapter', () => {
  it('resolves only the exact configured path and invokes get with no arguments', async () => {
    const get = vi.fn(function (this: unknown) { return 'provider-secret' })
    const env = environment(get)
    const reader = createCloudflareProviderChannelSecretStoreReader(env)

    await expect(reader?.({ path: 'providers/openai/primary' })).resolves.toBe('provider-secret')
    await expect(reader?.({ path: 'providers/openai' })).resolves.toBeUndefined()
    expect(get).toHaveBeenCalledOnce()
    expect(get.mock.calls[0]).toEqual([])
    expect(get.mock.contexts[0]).toBe(env.OPENAI_PRIMARY_SECRET)
  })

  it('supports a binding whose get method is defined on its prototype', async () => {
    class SecretBinding {
      get() {
        return 'prototype-secret'
      }
    }
    const reader = createCloudflareProviderChannelSecretStoreReader({
      OPENAI_PRIMARY_SECRET: new SecretBinding(),
      PROVIDER_CHANNEL_SECRET_BINDINGS: config,
    })

    await expect(reader?.({ path: 'providers/openai/primary' })).resolves.toBe(
      'prototype-secret',
    )
  })

  it.each([
    undefined,
    '',
    '{}',
    '[]',
    '{"providers/openai/primary":1}',
    '{"providers/openai/primary":"SAFE","extra":{"name":"UNKNOWN"}}',
    '{"secret/providers/openai":"SAFE"}',
    '{"providers/../admin":"SAFE"}',
    '{"providers/openai":"lowercase"}',
    '{"providers/openai":"UNSAFE-NAME"}',
    '{"providers/openai":"SAFE","providers\\u002fopenai":"OTHER"}',
  ])('rejects empty, malformed, duplicate, or unsafe config %#', (configured) => {
    expect(createCloudflareProviderChannelSecretStoreReader({
      PROVIDER_CHANNEL_SECRET_BINDINGS: configured,
    })).toBeUndefined()
  })

  it('caps the configured binding map at 64 entries', () => {
    const entries = Array.from({ length: 65 }, (_, index) => [
      `provider/key-${index}`,
      `SECRET_${index}`,
    ])
    expect(createCloudflareProviderChannelSecretStoreReader({
      PROVIDER_CHANNEL_SECRET_BINDINGS: JSON.stringify(Object.fromEntries(entries)),
    })).toBeUndefined()
  })

  it('does not enumerate the environment or consult unrelated properties', async () => {
    const get = vi.fn(() => 'provider-secret')
    const backing = environment(get)
    const ownKeys = vi.fn(() => { throw new Error('must not enumerate') })
    const env = new Proxy(backing, {
      get: () => { throw new Error('must not use property access') },
      ownKeys,
    })

    const reader = createCloudflareProviderChannelSecretStoreReader(env)
    await expect(reader?.({ path: 'providers/openai/primary' })).resolves.toBe('provider-secret')
    expect(ownKeys).not.toHaveBeenCalled()
  })

  it('rejects configuration and binding accessors without invoking them', async () => {
    const configAccessor = vi.fn(() => config)
    const configEnvironment = Object.defineProperty({}, 'PROVIDER_CHANNEL_SECRET_BINDINGS', {
      get: configAccessor,
    })
    expect(createCloudflareProviderChannelSecretStoreReader(configEnvironment)).toBeUndefined()
    expect(configAccessor).not.toHaveBeenCalled()

    const bindingAccessor = vi.fn(() => environment().OPENAI_PRIMARY_SECRET)
    const bindingEnvironment = Object.defineProperties({}, {
      OPENAI_PRIMARY_SECRET: { get: bindingAccessor },
      PROVIDER_CHANNEL_SECRET_BINDINGS: { value: config },
    })
    const reader = createCloudflareProviderChannelSecretStoreReader(bindingEnvironment)
    await expect(reader?.({ path: 'providers/openai/primary' })).resolves.toBeUndefined()
    expect(bindingAccessor).not.toHaveBeenCalled()
  })

  it('rejects missing bindings and accessor or non-function get properties', async () => {
    for (const binding of [undefined, {}, { get: 'not-a-function' }]) {
      const env = {
        PROVIDER_CHANNEL_SECRET_BINDINGS: config,
        ...(binding === undefined ? {} : { OPENAI_PRIMARY_SECRET: binding }),
      }
      const reader = createCloudflareProviderChannelSecretStoreReader(env)
      await expect(reader?.({ path: 'providers/openai/primary' })).resolves.toBeUndefined()
    }

    const getAccessor = vi.fn(() => () => 'secret')
    const binding = Object.defineProperty({}, 'get', { get: getAccessor })
    const reader = createCloudflareProviderChannelSecretStoreReader({
      OPENAI_PRIMARY_SECRET: binding,
      PROVIDER_CHANNEL_SECRET_BINDINGS: config,
    })
    await expect(reader?.({ path: 'providers/openai/primary' })).resolves.toBeUndefined()
    expect(getAccessor).not.toHaveBeenCalled()
  })

  it('fails closed when descriptor proxies, get calls, or returned promises fail', async () => {
    const hostileEnvironment = new Proxy({}, {
      getOwnPropertyDescriptor: () => { throw new Error('hostile') },
    })
    expect(createCloudflareProviderChannelSecretStoreReader(hostileEnvironment)).toBeUndefined()

    for (const get of [
      () => { throw new Error('secret error') },
      () => Promise.reject(new Error('secret rejection')),
    ]) {
      const reader = createCloudflareProviderChannelSecretStoreReader(environment(get))
      await expect(reader?.({ path: 'providers/openai/primary' })).resolves.toBeUndefined()
    }
  })

  it('does not call the binding when already aborted and stops waiting when aborted', async () => {
    const alreadyAborted = new AbortController()
    alreadyAborted.abort()
    const get = vi.fn(() => 'secret')
    const reader = createCloudflareProviderChannelSecretStoreReader(environment(get))
    await expect(reader?.({
      path: 'providers/openai/primary',
      signal: alreadyAborted.signal,
    })).resolves.toBeUndefined()
    expect(get).not.toHaveBeenCalled()

    const controller = new AbortController()
    const pendingReader = createCloudflareProviderChannelSecretStoreReader(
      environment(() => new Promise(() => {})),
    )
    const pending = pendingReader?.({
      path: 'providers/openai/primary',
      signal: controller.signal,
    })
    controller.abort()
    await expect(pending).resolves.toBeUndefined()
  })

  it('does not load the secret when an untrusted descriptor lookup cancels the request', async () => {
    const controller = new AbortController()
    const get = vi.fn(() => 'must-not-be-read')
    const binding = new Proxy({ get }, {
      getOwnPropertyDescriptor(target, property) {
        controller.abort()
        return Reflect.getOwnPropertyDescriptor(target, property)
      },
    })
    const reader = createCloudflareProviderChannelSecretStoreReader({
      OPENAI_PRIMARY_SECRET: binding,
      PROVIDER_CHANNEL_SECRET_BINDINGS: config,
    })

    await expect(reader?.({
      path: 'providers/openai/primary',
      signal: controller.signal,
    })).resolves.toBeUndefined()
    expect(get).not.toHaveBeenCalled()
  })
})
