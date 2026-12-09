import { inspect } from 'node:util'

import { describe, expect, it, vi } from 'vitest'

import {
  type ProviderChannelSecretStoreClock,
  type ProviderChannelSecretStoreReader,
  resolveProviderChannelSecretReferenceWithStore,
  resolveProviderChannelSecretStoreReference,
} from './provider-channel-secret-store.server'

function createClock() {
  let callback: (() => void) | undefined
  const handle = Object.freeze({ timer: true })
  const clock: ProviderChannelSecretStoreClock = {
    clearTimeout: vi.fn(),
    setTimeout: vi.fn((nextCallback) => {
      callback = nextCallback
      return handle
    }),
  }
  return {
    clock,
    expire: () => callback?.(),
    handle,
  }
}

describe('provider channel secret-store adapter boundary', () => {
  it('resolves env references without consulting the injected secret store', async () => {
    const readSecret = vi.fn(() => 'wrong-secret')
    const result = await resolveProviderChannelSecretReferenceWithStore(
      'env:PROVIDER_KEY',
      { environment: { PROVIDER_KEY: 'environment-secret' }, readSecret },
    )

    expect(result).toMatchObject({ configured: true, source: 'env' })
    expect(result.configured && result.value).toBe('environment-secret')
    expect(readSecret).not.toHaveBeenCalled()
  })

  it('keeps valid secret-store references unavailable without an injected reader', async () => {
    await expect(resolveProviderChannelSecretReferenceWithStore(
      'secret/provider/key',
      { environment: {} },
    )).resolves.toEqual({
      code: 'secret_store_unavailable',
      configured: false,
      source: 'secret-store',
    })
  })

  it('passes only the validated path and optional signal to the injected reader', async () => {
    const controller = new AbortController()
    const readSecret = vi.fn<ProviderChannelSecretStoreReader>(
      async () => '  sk-provider-secret  ',
    )

    const result = await resolveProviderChannelSecretStoreReference(
      'secret/providers/openai/primary-key',
      { readSecret, signal: controller.signal },
    )

    expect(readSecret).toHaveBeenCalledOnce()
    const request = readSecret.mock.calls[0]![0]
    expect(request.path).toBe('providers/openai/primary-key')
    expect(request.signal).toBeInstanceOf(AbortSignal)
    expect(request.signal).not.toBe(controller.signal)
    expect(request.signal?.aborted).toBe(false)
    expect(Object.keys(request)).toEqual(['signal'])
    expect(result).toMatchObject({ configured: true, source: 'secret-store' })
    expect(result.configured && result.value).toBe('sk-provider-secret')
  })

  it('supplies only a non-enumerable path plus the bounded resolver signal', async () => {
    const readSecret = vi.fn<ProviderChannelSecretStoreReader>(() => 'secret-value')
    await resolveProviderChannelSecretStoreReference('secret/provider/key', {
      readSecret,
    })
    expect(readSecret.mock.calls[0]![0].path).toBe('provider/key')
    expect(readSecret.mock.calls[0]![0].signal).toBeInstanceOf(AbortSignal)
    expect(Object.keys(readSecret.mock.calls[0]![0])).toEqual(['signal'])
  })

  it('uses a five-second default timeout and clears it after resolution', async () => {
    const { clock, handle } = createClock()

    await expect(resolveProviderChannelSecretStoreReference(
      'secret/provider/key',
      { clock, readSecret: () => 'secret-value' },
    )).resolves.toMatchObject({ configured: true, source: 'secret-store' })

    expect(clock.setTimeout).toHaveBeenCalledWith(expect.any(Function), 5_000)
    expect(clock.clearTimeout).toHaveBeenCalledWith(handle)
  })

  it('bounds configured timeouts to one millisecond through thirty seconds', async () => {
    for (const [timeoutMs, expected] of [
      [-1, 1],
      [40_000, 30_000],
      [Number.NaN, 5_000],
    ] as const) {
      const { clock } = createClock()
      await resolveProviderChannelSecretStoreReference('secret/provider/key', {
        clock,
        readSecret: () => 'secret-value',
        timeoutMs,
      })
      expect(clock.setTimeout).toHaveBeenCalledWith(expect.any(Function), expected)
    }
  })

  it('aborts the reader on timeout and ignores its late completion', async () => {
    const { clock, expire } = createClock()
    let finish: ((value: string) => void) | undefined
    let readerSignal: AbortSignal | undefined
    const readSecret = vi.fn<ProviderChannelSecretStoreReader>(({ signal }) => {
      readerSignal = signal
      return new Promise<string>((resolve) => { finish = resolve })
    })
    const pending = resolveProviderChannelSecretStoreReference(
      'secret/provider/key',
      { clock, readSecret, timeoutMs: 250 },
    )

    await Promise.resolve()
    expect(readerSignal?.aborted).toBe(false)
    expire()
    await expect(pending).resolves.toEqual({
      code: 'secret_store_unavailable',
      configured: false,
      source: 'secret-store',
    })
    expect(readerSignal?.aborted).toBe(true)

    finish?.('late-secret-value')
    await Promise.resolve()
  })

  it('combines caller cancellation with the resolver timeout signal', async () => {
    const controller = new AbortController()
    const { clock } = createClock()
    let readerSignal: AbortSignal | undefined
    const readSecret = vi.fn<ProviderChannelSecretStoreReader>(({ signal }) => {
      readerSignal = signal
      return new Promise(() => {})
    })
    const pending = resolveProviderChannelSecretStoreReference(
      'secret/provider/key',
      { clock, readSecret, signal: controller.signal },
    )

    await Promise.resolve()
    controller.abort()
    await expect(pending).resolves.toEqual({
      code: 'secret_store_unavailable',
      configured: false,
      source: 'secret-store',
    })
    expect(readerSignal?.aborted).toBe(true)
  })

  it('does not call the reader when the operation is already cancelled', async () => {
    const controller = new AbortController()
    controller.abort()
    const readSecret = vi.fn(() => 'secret-value')

    await expect(resolveProviderChannelSecretStoreReference(
      'secret/provider/key',
      { readSecret, signal: controller.signal },
    )).resolves.toEqual({
      code: 'secret_store_unavailable',
      configured: false,
      source: 'secret-store',
    })
    expect(readSecret).not.toHaveBeenCalled()
  })

  it('keeps the credential non-enumerable and immutable', async () => {
    const secret = 'sk-provider-super-secret'
    const result = await resolveProviderChannelSecretStoreReference(
      'secret/provider/key',
      { readSecret: () => secret },
    )

    expect(result.configured && result.value).toBe(secret)
    expect(JSON.stringify(result)).not.toContain(secret)
    expect({ ...result }).not.toHaveProperty('value')
    expect(inspect(result)).not.toContain(secret)
    expect(Object.getOwnPropertyDescriptor(result, 'value')).toMatchObject({
      configurable: false,
      enumerable: false,
      writable: false,
    })
  })

  it.each([
    null,
    '',
    'env:PROVIDER_KEY',
    'secret/',
    'secret/../provider',
    'secret/provider/../primary',
    'secret/provider//primary',
    `secret/${'a'.repeat(65)}`,
    `secret/${'a'.repeat(153)}`,
  ])('rejects malformed reference %j without calling the adapter', async (reference) => {
    const readSecret = vi.fn(() => 'must-not-be-read')
    await expect(resolveProviderChannelSecretStoreReference(reference, {
      readSecret,
    })).resolves.toEqual({
      code: 'invalid_reference',
      configured: false,
      source: 'secret-store',
    })
    expect(readSecret).not.toHaveBeenCalled()
  })

  it.each([undefined, null, '', '   '] as const)(
    'collapses empty adapter value %j to missing_value',
    async (value) => {
      await expect(resolveProviderChannelSecretStoreReference(
        'secret/provider/key',
        { readSecret: () => value },
      )).resolves.toEqual({
        code: 'missing_value',
        configured: false,
        source: 'secret-store',
      })
    },
  )

  it.each(['xxx', 'XXX', 'replace-me', 'sk-live-replace-me-later'])(
    'collapses placeholder adapter value %j to placeholder_value',
    async (value) => {
      await expect(resolveProviderChannelSecretStoreReference(
        'secret/provider/key',
        { readSecret: () => value },
      )).resolves.toEqual({
        code: 'placeholder_value',
        configured: false,
        source: 'secret-store',
      })
    },
  )

  it.each([
    'credential\nvalue',
    'credential\tvalue',
    'credential\0value',
    'x'.repeat(16_385),
  ])('fails closed for unsafe adapter value', async (value) => {
    await expect(resolveProviderChannelSecretStoreReference(
      'secret/provider/key',
      { readSecret: () => value },
    )).resolves.toEqual({
      code: 'secret_store_unavailable',
      configured: false,
      source: 'secret-store',
    })
  })

  it('collapses sync and async adapter failures without logging details', async () => {
    const error = new Error('vault host and credential must stay private')
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    for (const readSecret of [
      () => { throw error },
      async () => { throw error },
    ]) {
      await expect(resolveProviderChannelSecretStoreReference(
        'secret/provider/key',
        { readSecret },
      )).resolves.toEqual({
        code: 'secret_store_unavailable',
        configured: false,
        source: 'secret-store',
      })
    }

    expect(log).not.toHaveBeenCalled()
    expect(warn).not.toHaveBeenCalled()
    log.mockRestore()
    warn.mockRestore()
  })
})
