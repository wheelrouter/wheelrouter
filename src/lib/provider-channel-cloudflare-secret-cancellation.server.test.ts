import { getEventListeners } from 'node:events'
import { setImmediate } from 'node:timers/promises'
import { describe, expect, it, vi } from 'vitest'

import { createCloudflareProviderChannelSecretStoreReader } from './provider-channel-cloudflare-secret-store.server'

const path = 'providers/synthetic/primary'
const secret = 'synthetic-cancellation-test-secret'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function createReader(get: () => Promise<string>) {
  const reader = createCloudflareProviderChannelSecretStoreReader({
    PROVIDER_CHANNEL_SECRET_BINDINGS: JSON.stringify({
      [path]: 'SYNTHETIC_SECRET',
    }),
    SYNTHETIC_SECRET: { get },
  })
  if (!reader) throw new Error('Synthetic binding configuration was rejected')
  return reader
}

describe('Cloudflare secret reader cancellation at result delivery', () => {
  it('returns undefined when the read resolves then an abort microtask runs before delivery', async () => {
    const controller = new AbortController()
    const bindingRead = deferred<string>()
    const timeline: string[] = []
    const reader = createReader(() => {
      timeline.push('binding get')
      return bindingRead.promise
    })
    const pending = Promise.resolve(reader({ path, signal: controller.signal })).then(value => {
      timeline.push('reader delivered')
      return value
    })

    // Resolving queues the binding's fulfillment reaction first. Cancellation
    // then runs in a microtask before the reader can deliver that result.
    bindingRead.resolve(secret)
    timeline.push('binding resolved')
    queueMicrotask(() => {
      controller.abort()
      timeline.push('abort microtask')
    })

    const result = await pending
    expect(timeline).toEqual([
      'binding get',
      'binding resolved',
      'abort microtask',
      'reader delivered',
    ])
    expect(controller.signal.aborted).toBe(true)
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0)
    expect(result).toBeUndefined()
  })

  it('delivers a resolved secret without cancellation and removes the abort listener', async () => {
    const controller = new AbortController()
    const bindingRead = deferred<string>()
    const get = vi.fn(() => bindingRead.promise)
    const reader = createReader(get)
    const pending = reader({ path, signal: controller.signal })

    expect(getEventListeners(controller.signal, 'abort').length).toBeGreaterThan(0)
    bindingRead.resolve(secret)

    await expect(pending).resolves.toBe(secret)
    expect(get).toHaveBeenCalledExactlyOnceWith()
    expect(controller.signal.aborted).toBe(false)
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0)
  })

  it('delivers a resolved secret when no signal is supplied', async () => {
    const bindingRead = deferred<string>()
    const get = vi.fn(() => bindingRead.promise)
    const reader = createReader(get)
    const pending = reader({ path })

    bindingRead.resolve(secret)

    await expect(pending).resolves.toBe(secret)
    expect(get).toHaveBeenCalledExactlyOnceWith()
  })

  it('returns undefined for a rejected read and removes the abort listener', async () => {
    const controller = new AbortController()
    const bindingRead = deferred<string>()
    const reader = createReader(() => bindingRead.promise)
    const pending = reader({ path, signal: controller.signal })

    expect(getEventListeners(controller.signal, 'abort').length).toBeGreaterThan(0)
    bindingRead.reject(new Error('Synthetic binding failure'))

    await expect(pending).resolves.toBeUndefined()
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0)
  })

  it('settles on abort, cleans up, and handles a later binding rejection', async () => {
    const controller = new AbortController()
    const bindingRead = deferred<string>()
    const reader = createReader(() => bindingRead.promise)
    const pending = reader({ path, signal: controller.signal })

    expect(getEventListeners(controller.signal, 'abort').length).toBeGreaterThan(0)
    controller.abort()

    // The reader must settle while the binding is still pending.
    await expect(pending).resolves.toBeUndefined()
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0)

    bindingRead.reject(new Error('Synthetic late binding failure'))
    // Leave the binding promise uncaught by the test: Vitest reports any
    // unhandled rejection. Yield an event-loop turn so that report can fire.
    await setImmediate()

    await expect(pending).resolves.toBeUndefined()
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0)
  })
})
