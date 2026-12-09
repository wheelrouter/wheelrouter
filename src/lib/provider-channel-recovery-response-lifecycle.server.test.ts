import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ProviderChannelKeyReferenceMap } from './provider-channel-key-reference-loader.server'
import {
  runScheduledProviderChannelRecovery,
  type ScheduledProviderChannelRecoveryDependencies,
} from './provider-channel-recovery-runtime.server'

// Block the database boundary even if an injected storage dependency regresses.
vi.mock('#/db', () => ({
  db: new Proxy({}, {
    get() { throw new Error('Database access is forbidden in lifecycle tests') },
  }),
}))

const now = new Date('2026-09-25T00:01:00.000Z')
const privateBaseUrl = 'https://recovery-private.example.test/private-provider/v1'
const privateReference = 'secret/providers/private-recovery/key'
const privateCredential = 'synthetic-private-recovery-credential'
const privateBody = 'synthetic-private-provider-response-body'
const privateError = 'synthetic-private-cleanup-error'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((settle) => { resolve = settle })
  return { promise, resolve }
}

function responseFixture(ok: boolean, cancelResult: () => Promise<void>) {
  const read = vi.fn((): never => {
    throw new Error(privateBody)
  })
  const stream = new ReadableStream<Uint8Array>({ pull: read }, { highWaterMark: 0 })
  const cancel = vi.spyOn(stream, 'cancel').mockImplementation(cancelResult)
  vi.spyOn(stream, 'getReader').mockImplementation(read)
  vi.spyOn(stream, 'tee').mockImplementation(read)
  const response = new Response(stream, { status: ok ? 200 : 503 })
  for (const method of ['arrayBuffer', 'blob', 'formData', 'json', 'text', 'clone'] as const) {
    vi.spyOn(response, method).mockImplementation(read)
  }
  const readMetadata = vi.fn((): never => {
    throw new Error('synthetic-private-response-metadata')
  })
  for (const field of ['headers', 'status', 'statusText', 'url', 'redirected'] as const) {
    Object.defineProperty(response, field, { get: readMetadata })
  }
  return { cancel, read, readMetadata, response }
}

function harness(fetchImpl: typeof fetch, ids = ['recovery-one']) {
  const references: Record<string, string> = {}
  for (const id of ids) {
    Object.defineProperty(references, id, { enumerable: false, value: privateReference })
  }
  const loadKeyReferences = vi.fn(async (): Promise<ProviderChannelKeyReferenceMap> =>
    Object.freeze(references))
  const readSecret = vi.fn(async () => privateCredential)
  const persistResult = vi.fn<NonNullable<ScheduledProviderChannelRecoveryDependencies['persistResult']>>(
    async () => true,
  )
  const dependencies: ScheduledProviderChannelRecoveryDependencies = {
    environment: {},
    fetchImpl,
    loadDueDegradedChannels: async () => ids.map(id => ({
      baseUrl: privateBaseUrl,
      failureCount: 3,
      id,
      lastFailureAt: new Date('2026-09-25T00:00:00.000Z'),
      provider: 'openai',
      status: 'degraded',
    })),
    loadKeyReferences,
    now: () => new Date(),
    persistResult,
    readSecret,
  }
  return {
    loadKeyReferences,
    persistResult,
    readSecret,
    run: () => runScheduledProviderChannelRecovery({
      batchLimit: ids.length,
      concurrency: 1,
      timeoutMs: 1_000,
    }, dependencies),
  }
}

function expectNoPrivateFields(value: unknown) {
  const serialized = JSON.stringify(value)
  for (const raw of [
    privateBaseUrl, privateReference, privateCredential, privateBody, privateError,
    'synthetic-private-response-metadata',
  ]) {
    expect(serialized).not.toContain(raw)
  }
}

describe('scheduled provider recovery response lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    vi.stubGlobal('fetch', vi.fn(() => {
      throw new Error('Live network access is forbidden in lifecycle tests')
    }))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.spyOn(console, 'log').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('keeps one fixed failure after timeout and cancels a late successful response without reading it', async () => {
    const late = deferred<Response>()
    const fixture = responseFixture(true, async () => undefined)
    const fetchImpl = vi.fn<typeof fetch>(() => late.promise)
    const recovery = harness(fetchImpl)
    const pending = recovery.run()
    await vi.advanceTimersByTimeAsync(0)

    expect(fetchImpl).toHaveBeenCalledOnce()
    const signal = fetchImpl.mock.calls[0]![1]?.signal
    expect(signal).toBeInstanceOf(AbortSignal)
    expect(signal?.aborted).toBe(false)
    expect(fetchImpl.mock.calls[0]![1]?.method).toBe('GET')
    expect(recovery.loadKeyReferences).toHaveBeenCalledWith(['recovery-one'])
    expect(recovery.readSecret).toHaveBeenCalledOnce()

    await vi.advanceTimersByTimeAsync(1_000)
    const result = await pending
    expect(signal?.aborted).toBe(true)
    expect(result).toEqual([{ channelId: 'recovery-one', outcome: 'failed' }])
    expect(recovery.persistResult.mock.calls).toEqual([[{
      channelId: 'recovery-one', code: 'recovery_probe_failed', healthy: false,
    }]])

    late.resolve(fixture.response)
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(2_000)

    expect.soft(fixture.cancel).toHaveBeenCalledOnce()
    expect(fixture.read).not.toHaveBeenCalled()
    expect(fixture.readMetadata).not.toHaveBeenCalled()
    expect(recovery.persistResult.mock.calls).toEqual([[{
      channelId: 'recovery-one', code: 'recovery_probe_failed', healthy: false,
    }]])
    expectNoPrivateFields({ result, records: recovery.persistResult.mock.calls })
    expect(console.error).not.toHaveBeenCalled()
    expect(console.warn).not.toHaveBeenCalled()
    expect(console.log).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('finishes both candidates before the deadline at concurrency one while cancellation never settles', async () => {
    const firstResponse = deferred<Response>()
    const neverCancelled = deferred<void>()
    const first = responseFixture(true, () => neverCancelled.promise)
    const second = responseFixture(true, async () => undefined)
    const fetchImpl = vi.fn<typeof fetch>()
      .mockImplementationOnce(() => firstResponse.promise)
      .mockResolvedValueOnce(second.response)
    const recovery = harness(fetchImpl, ['recovery-one', 'recovery-two'])
    let completed = false
    const pending = recovery.run().then(result => {
      completed = true
      return result
    })
    await vi.advanceTimersByTimeAsync(900)
    expect(fetchImpl).toHaveBeenCalledOnce()
    firstResponse.resolve(first.response)
    await vi.advanceTimersByTimeAsync(0)

    expect(completed, 'body cancellation must not occupy the worker until timeout').toBe(true)
    expect(Date.now() - now.getTime()).toBe(900)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect.soft(first.cancel).toHaveBeenCalledOnce()
    expect.soft(second.cancel).toHaveBeenCalledOnce()
    const result = await pending
    expect(result).toEqual([
      { channelId: 'recovery-one', outcome: 'succeeded' },
      { channelId: 'recovery-two', outcome: 'succeeded' },
    ])
    expect(recovery.persistResult.mock.calls).toEqual([
      [{ channelId: 'recovery-one', code: 'recovery_probe_succeeded', healthy: true }],
      [{ channelId: 'recovery-two', code: 'recovery_probe_succeeded', healthy: true }],
    ])
    for (const fixture of [first, second]) {
      expect(fixture.read).not.toHaveBeenCalled()
      expect(fixture.readMetadata).not.toHaveBeenCalled()
    }
    expect(vi.getTimerCount()).toBe(0)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(recovery.persistResult).toHaveBeenCalledTimes(2)
    for (const [, init] of fetchImpl.mock.calls) expect(init?.signal?.aborted).toBe(false)
    expectNoPrivateFields({ result, records: recovery.persistResult.mock.calls })
  })

  it.each(['rejects', 'throws'] as const)(
    'preserves successful health and remains silent when body cancellation %s',
    async (failure) => {
      const fixture = responseFixture(true, () => {
        const error = new Error(`${privateError}: ${privateCredential} at ${privateBaseUrl}`)
        if (failure === 'throws') throw error
        return Promise.reject(error)
      })
      const recovery = harness(vi.fn<typeof fetch>().mockResolvedValue(fixture.response))
      const pending = recovery.run()
      await vi.advanceTimersByTimeAsync(0)
      const result = await pending

      expect.soft(fixture.cancel).toHaveBeenCalledOnce()
      expect(result).toEqual([{ channelId: 'recovery-one', outcome: 'succeeded' }])
      expect(recovery.persistResult.mock.calls).toEqual([[{
        channelId: 'recovery-one', code: 'recovery_probe_succeeded', healthy: true,
      }]])
      expect(fixture.read).not.toHaveBeenCalled()
      expect(fixture.readMetadata).not.toHaveBeenCalled()
      expect(console.error).not.toHaveBeenCalled()
      expect(console.warn).not.toHaveBeenCalled()
      expect(console.log).not.toHaveBeenCalled()
      expectNoPrivateFields({ result, records: recovery.persistResult.mock.calls })
      expect(vi.getTimerCount()).toBe(0)
    },
  )

  it('cancels unsuccessful HTTP responses without reading their private contents', async () => {
    const fixture = responseFixture(false, async () => undefined)
    const recovery = harness(vi.fn<typeof fetch>().mockResolvedValue(fixture.response))
    const pending = recovery.run()
    await vi.advanceTimersByTimeAsync(0)
    const result = await pending

    expect.soft(fixture.cancel).toHaveBeenCalledOnce()
    expect(result).toEqual([{ channelId: 'recovery-one', outcome: 'failed' }])
    expect(recovery.persistResult.mock.calls).toEqual([[{
      channelId: 'recovery-one', code: 'recovery_probe_failed', healthy: false,
    }]])
    expect(fixture.read).not.toHaveBeenCalled()
    expect(fixture.readMetadata).not.toHaveBeenCalled()
    expectNoPrivateFields({ result, records: recovery.persistResult.mock.calls })
  })

  it.each([true, false])('accepts an existing minimal transport response with ok=%s', async (ok) => {
    // The runtime dependency is typed as fetch; the HTTP probe contract only
    // requires ok, so model legacy transport mocks at this adapter boundary.
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue({ ok } as Response)
    const recovery = harness(fetchImpl)
    const pending = recovery.run()
    await vi.advanceTimersByTimeAsync(0)

    expect(await pending).toEqual([{
      channelId: 'recovery-one', outcome: ok ? 'succeeded' : 'failed',
    }])
    expect(recovery.persistResult.mock.calls).toEqual([[{
      channelId: 'recovery-one',
      code: ok ? 'recovery_probe_succeeded' : 'recovery_probe_failed',
      healthy: ok,
    }]])
  })
})
