import { getEventListeners } from 'node:events'

import { describe, expect, it, vi } from 'vitest'

import {
  type ProviderChannelSecretStoreClock,
  type ProviderChannelSecretStoreReader,
  resolveProviderChannelSecretStoreReference,
} from './provider-channel-secret-store.server'

const fixtureValue = 'synthetic-cancellation-test-value'

function startDeferredResolution() {
  const timeline: string[] = []
  const caller = new AbortController()
  const handle = Object.freeze({ timer: 'resolver' })
  let timeout: (() => void) | undefined
  const clock = {
    setTimeout: vi.fn((callback: () => void, _delayMs: number) => {
      timeout = callback
      return handle
    }),
    clearTimeout: vi.fn((timer: unknown) => {
      if (timer === handle) timeout = undefined
    }),
  } satisfies ProviderChannelSecretStoreClock
  let resolveRead!: (value: string) => void
  const deferredRead = new Promise<string>((resolve) => { resolveRead = resolve })
  void deferredRead.then(() => { timeline.push('read fulfilled') })
  const readSecret = vi.fn<ProviderChannelSecretStoreReader>(() => deferredRead)
  const pending = resolveProviderChannelSecretStoreReference(
    'secret/provider/cancellation-test',
    { clock, readSecret, signal: caller.signal, timeoutMs: 250 },
  ).then((result) => {
    timeline.push('result delivered')
    return result
  })
  expect(readSecret).toHaveBeenCalledOnce()
  const readerSignal = readSecret.mock.calls[0]![0].signal
  if (!readerSignal) throw new Error('Reader must receive a cancellation signal')
  expect(readerSignal.aborted).toBe(false)
  expect(clock.setTimeout).toHaveBeenCalledWith(expect.any(Function), 250)
  expect(getEventListeners(caller.signal, 'abort')).toHaveLength(1)
  expect(getEventListeners(readerSignal, 'abort')).toHaveLength(1)

  return {
    caller,
    pending,
    readerSignal,
    resolveRead,
    timeline,
    expire: () => {
      if (!timeout) throw new Error('Resolver timer must still be active')
      timeout()
    },
    expectCleanup: () => {
      expect(clock.clearTimeout).toHaveBeenCalledExactlyOnceWith(handle)
      expect(timeout).toBeUndefined()
      expect(getEventListeners(caller.signal, 'abort')).toHaveLength(0)
      expect(getEventListeners(readerSignal, 'abort')).toHaveLength(0)
    },
  }
}

describe('provider channel secret-store cancellation before delivery', () => {
  it.each(['caller abort', 'timeout'] as const)(
    'fails closed when %s follows read fulfillment but precedes delivery',
    async (cancellation) => {
      const resolution = startDeferredResolution()

      // The read's fulfillment reactions are queued first. Cancellation runs
      // before the resolver resumes from Promise.race, even if the read wins.
      resolution.resolveRead(fixtureValue)
      queueMicrotask(() => {
        resolution.timeline.push(cancellation)
        if (cancellation === 'caller abort') resolution.caller.abort()
        else resolution.expire()
      })
      const result = await resolution.pending

      expect(resolution.timeline).toEqual([
        'read fulfilled',
        cancellation,
        'result delivered',
      ])
      expect(resolution.readerSignal.aborted).toBe(true)
      expect(resolution.caller.signal.aborted).toBe(cancellation === 'caller abort')
      resolution.expectCleanup()
      expect(result).toEqual({
        code: 'secret_store_unavailable',
        configured: false,
        source: 'secret-store',
      })
      expect(result).not.toHaveProperty('value')
    },
  )

  it('delivers an uncancelled deferred read and releases its timer and listeners', async () => {
    const resolution = startDeferredResolution()

    resolution.resolveRead(fixtureValue)
    queueMicrotask(() => { resolution.timeline.push('uncancelled checkpoint') })
    const result = await resolution.pending

    expect(resolution.timeline).toEqual([
      'read fulfilled',
      'uncancelled checkpoint',
      'result delivered',
    ])
    expect(resolution.readerSignal.aborted).toBe(false)
    resolution.expectCleanup()
    expect(result).toMatchObject({ configured: true, source: 'secret-store' })
    expect(result.configured && result.value).toBe(fixtureValue)

    // A completed resolution must no longer forward later caller cancellation.
    resolution.caller.abort()
    expect(resolution.readerSignal.aborted).toBe(false)
  })
})
