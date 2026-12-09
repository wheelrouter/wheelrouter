import { describe, expect, it, vi } from 'vitest'

import { managedProviderChannelProviders } from '#/lib/ai/provider-channel-provider-policy'
import {
  type ProviderChannelRecoveryFetch,
  probeManagedProviderChannelHttpRecovery,
} from './provider-channel-http-recovery-probe.server'

const signal = new AbortController().signal

const lifecycleInput = {
  baseUrl: 'https://provider.example/v1',
  credential: 'synthetic-recovery-credential',
  provider: 'openai',
  signal,
}

describe('provider recovery GET response lifecycle', () => {
  it.each([true, false])('cancels the unread response stream when ok is %s', async (ok) => {
    const cancel = vi.fn()
    const pull = vi.fn()
    const body = new ReadableStream({ cancel, pull }, { highWaterMark: 0 })
    const getReader = vi.spyOn(body, 'getReader')
    const read = vi.fn(() => { throw new Error('response content must not be read') })
    const response = {
      ok,
      body,
      json: read,
      text: read,
      arrayBuffer: read,
      blob: read,
      formData: read,
      bytes: read,
      get status() { return read() },
      get headers() { return read() },
    }
    const fetchImpl = vi.fn<ProviderChannelRecoveryFetch>(async () => response)

    await expect(probeManagedProviderChannelHttpRecovery(lifecycleInput, fetchImpl))
      .resolves.toBe(ok)

    expect(cancel).toHaveBeenCalledOnce()
    expect(pull).not.toHaveBeenCalled()
    expect(getReader).not.toHaveBeenCalled()
    expect(read).not.toHaveBeenCalled()
    expect(body.locked).toBe(false)
  })

  it.each([true, false])('accepts a null response body when ok is %s', async (ok) => {
    const fetchImpl = vi.fn<ProviderChannelRecoveryFetch>(async () => ({ ok, body: null }))

    await expect(probeManagedProviderChannelHttpRecovery(lifecycleInput, fetchImpl))
      .resolves.toBe(ok)
  })

  it.each([
    { ok: true, failure: 'throw' },
    { ok: false, failure: 'throw' },
    { ok: true, failure: 'reject' },
    { ok: false, failure: 'reject' },
  ])('silently preserves ok=$ok when cancellation fails by $failure', async ({ ok, failure }) => {
    const cancel = vi.fn(() => {
      const error = new Error('synthetic cleanup detail must remain private')
      if (failure === 'throw') throw error
      return Promise.reject(error)
    })
    const fetchImpl = vi.fn<ProviderChannelRecoveryFetch>(async () => ({ ok, body: { cancel } }))
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => undefined)

    try {
      await expect(probeManagedProviderChannelHttpRecovery(lifecycleInput, fetchImpl))
        .resolves.toBe(ok)
      // Let an unhandled cleanup rejection reach the test runner if it escapes.
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      expect(cancel).toHaveBeenCalledOnce()
      expect(consoleError).not.toHaveBeenCalled()
      expect(consoleWarn).not.toHaveBeenCalled()
      expect(consoleLog).not.toHaveBeenCalled()
    } finally {
      consoleError.mockRestore()
      consoleWarn.mockRestore()
      consoleLog.mockRestore()
    }
  })

  it.each([true, false])('completes while cancellation is still pending when ok is %s', async (ok) => {
    let finishCancellation!: () => void
    const cancellation = new Promise<void>((resolve) => { finishCancellation = resolve })
    const cancel = vi.fn(() => cancellation)
    const fetchImpl = vi.fn<ProviderChannelRecoveryFetch>(async () => ({ ok, body: { cancel } }))
    let timeout: ReturnType<typeof setTimeout> | undefined

    try {
      const result = await Promise.race([
        probeManagedProviderChannelHttpRecovery(lifecycleInput, fetchImpl),
        new Promise<'blocked'>((resolve) => {
          timeout = setTimeout(() => resolve('blocked'), 100)
        }),
      ])
      expect(result).toBe(ok)
      expect(cancel).toHaveBeenCalledOnce()
    } finally {
      clearTimeout(timeout)
      finishCancellation()
    }
  })

  it.each([true, false])('cancels a late response and returns false after inflight abort when ok is %s', async (ok) => {
    const controller = new AbortController()
    const cancel = vi.fn()
    const pull = vi.fn()
    const body = new ReadableStream({ cancel, pull }, { highWaterMark: 0 })
    const response = { ok, body }
    let respond!: (value: typeof response) => void
    const inflightResponse = new Promise<typeof response>((resolve) => { respond = resolve })
    const fetchImpl = vi.fn<ProviderChannelRecoveryFetch>(() => inflightResponse)

    const result = probeManagedProviderChannelHttpRecovery({
      ...lifecycleInput,
      signal: controller.signal,
    }, fetchImpl)
    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(fetchImpl.mock.calls[0]![1]?.signal).toBe(controller.signal)
    controller.abort()
    respond(response)

    await expect(result).resolves.toBe(false)
    expect(cancel).toHaveBeenCalledOnce()
    expect(pull).not.toHaveBeenCalled()
    expect(body.locked).toBe(false)
  })
})

describe('managed provider channel HTTP recovery probe', () => {
  it.each(managedProviderChannelProviders.filter((provider) => provider !== 'anthropic'))(
    'uses a bearer-authenticated GET against the %s model list',
    async (provider) => {
      const fetchImpl = vi.fn<ProviderChannelRecoveryFetch>(async () => ({ ok: true }))

      await expect(probeManagedProviderChannelHttpRecovery({
        baseUrl: 'https://provider.example/openai/v1///',
        credential: 'managed-secret',
        provider,
        signal,
      }, fetchImpl)).resolves.toBe(true)

      expect(fetchImpl).toHaveBeenCalledOnce()
      const [url, init] = fetchImpl.mock.calls[0]!
      expect(url.toString()).toBe('https://provider.example/openai/v1/models')
      expect(init).toMatchObject({
        headers: {
          accept: 'application/json',
          authorization: 'Bearer managed-secret',
        },
        method: 'GET',
        redirect: 'error',
        signal,
      })
      expect(init?.headers).not.toHaveProperty('x-api-key')
    },
  )

  it('normalizes Anthropic roots and uses Anthropic authentication headers', async () => {
    const fetchImpl = vi.fn<ProviderChannelRecoveryFetch>(async () => ({ ok: true }))

    await expect(probeManagedProviderChannelHttpRecovery({
      baseUrl: 'https://anthropic.example/proxy/',
      credential: 'anthropic-secret',
      provider: 'anthropic',
      signal,
    }, fetchImpl)).resolves.toBe(true)

    expect(fetchImpl).toHaveBeenCalledWith(
      new URL('https://anthropic.example/proxy/v1/models'),
      {
        headers: {
          accept: 'application/json',
          'anthropic-version': '2023-06-01',
          'x-api-key': 'anthropic-secret',
        },
        method: 'GET',
        redirect: 'error',
        signal,
      },
    )
  })

  it('does not duplicate Anthropic v1 paths', async () => {
    const fetchImpl = vi.fn<ProviderChannelRecoveryFetch>(async () => ({ ok: true }))

    await probeManagedProviderChannelHttpRecovery({
      baseUrl: 'https://anthropic.example/proxy/v1/',
      credential: 'secret',
      provider: 'anthropic',
      signal,
    }, fetchImpl)

    expect(fetchImpl.mock.calls[0]![0].toString()).toBe(
      'https://anthropic.example/proxy/v1/models',
    )
  })

  it.each([
    'http://provider.example/v1',
    'https://user:password@provider.example/v1',
    'https://provider.example/v1?api_key=secret',
    'https://provider.example/v1#secret',
    'not a URL',
  ])('rejects unsafe base URL %s without fetching', async (baseUrl) => {
    const fetchImpl = vi.fn<ProviderChannelRecoveryFetch>(async () => ({ ok: true }))

    await expect(probeManagedProviderChannelHttpRecovery({
      baseUrl,
      credential: 'secret',
      provider: 'openai',
      signal,
    }, fetchImpl)).resolves.toBe(false)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('rejects providers outside the managed allowlist and invalid credentials', async () => {
    const fetchImpl = vi.fn<ProviderChannelRecoveryFetch>(async () => ({ ok: true }))
    const inputs = [
      { credential: 'secret', provider: 'openrouter' },
      { credential: '', provider: 'openai' },
      { credential: 'secret\r\ninjected: value', provider: 'openai' },
    ]

    for (const input of inputs) {
      await expect(probeManagedProviderChannelHttpRecovery({
        baseUrl: 'https://provider.example/v1',
        signal,
        ...input,
      }, fetchImpl)).resolves.toBe(false)
    }
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('consumes AbortSignal and skips fetch when already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchImpl = vi.fn<ProviderChannelRecoveryFetch>(async () => ({ ok: true }))

    await expect(probeManagedProviderChannelHttpRecovery({
      baseUrl: 'https://provider.example/v1',
      credential: 'secret',
      provider: 'openai',
      signal: controller.signal,
    }, fetchImpl)).resolves.toBe(false)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns false for non-ok responses and redacts transport errors', async () => {
    const failedFetch = vi.fn<ProviderChannelRecoveryFetch>(async () => ({ ok: false }))
    const throwingFetch = vi.fn<ProviderChannelRecoveryFetch>(async () => {
      throw new Error('managed-secret at https://private.example?token=raw')
    })
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    try {
      const input = {
        baseUrl: 'https://provider.example/v1',
        credential: 'managed-secret',
        provider: 'openai',
        signal,
      }
      await expect(probeManagedProviderChannelHttpRecovery(input, failedFetch))
        .resolves.toBe(false)
      await expect(probeManagedProviderChannelHttpRecovery(input, throwingFetch))
        .resolves.toBe(false)
      expect(consoleError).not.toHaveBeenCalled()
      expect(consoleWarn).not.toHaveBeenCalled()
    } finally {
      consoleError.mockRestore()
      consoleWarn.mockRestore()
    }
  })
})
