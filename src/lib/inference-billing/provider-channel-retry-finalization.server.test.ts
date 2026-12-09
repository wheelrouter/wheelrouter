import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  finalizeManagedProviderChannelRetryableFailure,
  finalizeManagedProviderChannelRetryableFailureWithTransaction,
  ProviderChannelRetryFinalizationConflictError,
} from './provider-channel-retry-finalization.server'
import { mayRetryManagedProviderChannel } from './provider-channel-retry-policy'

type Transaction = Parameters<
  typeof finalizeManagedProviderChannelRetryableFailureWithTransaction
>[0]
type Receipt = Awaited<ReturnType<typeof finalizeManagedProviderChannelRetryableFailure>>

const mocks = await vi.hoisted(async () => {
  const blockedIO = vi.fn((): never => {
    throw new Error('Live database and network access are forbidden in this offline suite.')
  })
  vi.stubGlobal('fetch', blockedIO)
  const net = await import('node:net')
  const { default: tls } = await import('node:tls')
  const socketConnect = vi.spyOn(net.Socket.prototype, 'connect').mockImplementation(blockedIO)
  const tlsConnect = vi.spyOn(tls, 'connect').mockImplementation(blockedIO)

  return {
    blockedIO,
    socketConnect,
    tlsConnect,
    transaction: vi.fn<(callback: (transaction: Transaction) => Promise<Receipt>) => Promise<Receipt>>(),
    createStore: vi.fn(),
    finalizeAttempt: vi.fn(),
    finalizeTokenReservation: vi.fn(),
  }
})

// Replace the complete persistence modules before importing the subject; no real
// DB initialization or persistence dependency graph runs in this suite.
vi.mock('#/db', () => ({
  db: new Proxy({ transaction: mocks.transaction }, {
    get(target, property) {
      if (property === 'transaction') return target.transaction
      return mocks.blockedIO()
    },
  }),
}))
vi.mock('#/lib/api-key-token-limit.server', () => ({
  finalizeApiKeyTokenReservationWithTransaction: mocks.finalizeTokenReservation,
}))
vi.mock('./non-streaming-persistence.server', () => ({
  createDrizzleLifecycleStore: mocks.createStore,
  finalizeInferenceBillingAttemptAtZeroCostWithStore: mocks.finalizeAttempt,
}))

beforeEach(() => {
  for (const mock of [
    mocks.transaction,
    mocks.createStore,
    mocks.finalizeAttempt,
    mocks.finalizeTokenReservation,
  ]) {
    mock.mockReset().mockImplementation(mocks.blockedIO)
  }
  mocks.blockedIO.mockClear()
})

afterEach(() => {
  expect(mocks.blockedIO).not.toHaveBeenCalled()
})

afterAll(() => {
  mocks.socketConnect.mockRestore()
  mocks.tlsConnect.mockRestore()
  vi.unstubAllGlobals()
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function wrapperFixture() {
  // These opaque adapter doubles are only passed through to mocked persistence.
  // No real transaction/store exists; attempted queries fail immediately.
  const transaction: Transaction = Object.freeze({
    execute: mocks.blockedIO,
    select: mocks.blockedIO,
    insert: mocks.blockedIO,
    update: mocks.blockedIO,
    delete: mocks.blockedIO,
    transaction: mocks.blockedIO,
  }) as never
  const store = Object.freeze({ finalizeAttempt: mocks.blockedIO })
  mocks.createStore.mockReturnValue(store)
  mocks.finalizeAttempt.mockResolvedValue({ attemptId: input.attemptId })
  mocks.finalizeTokenReservation.mockResolvedValue({ state: 'settled' })
  return { transaction, store }
}

const input = {
  attemptId: 'attempt-1',
  attemptIndex: 0,
  channelId: 'channel-1',
  providerRequestId: 'provider-request-1',
  requestId: 'request-1',
  tokenReservationId: 'chat:request-1:0',
} as const

describe('Provider Channel retry finalization', () => {
  it('passes the same transaction to both finalizers and builds policy-approved evidence', async () => {
    const transaction = {} as never
    const finalizeAttempt = vi.fn(async () => ({ attemptId: input.attemptId }))
    const finalizeTokenReservation = vi.fn(async () => ({ state: 'settled' }))

    const receipt = await finalizeManagedProviderChannelRetryableFailureWithTransaction(
      transaction,
      input,
      { finalizeAttempt, finalizeTokenReservation },
    )

    expect(finalizeAttempt).toHaveBeenCalledWith(transaction, input)
    expect(finalizeTokenReservation).toHaveBeenCalledWith(transaction, input)
    expect(mayRetryManagedProviderChannel({
      expectedIdentity: {
        attemptId: input.attemptId,
        channelId: input.channelId,
        requestId: input.requestId,
      },
      previousAttemptReceipt: receipt,
    })).toBe(true)
  })

  it('fails closed when the exact attempt identity is not finalized', async () => {
    await expect(finalizeManagedProviderChannelRetryableFailureWithTransaction(
      {} as never,
      input,
      {
        finalizeAttempt: vi.fn(async () => ({ attemptId: 'attempt-2' })),
        finalizeTokenReservation: vi.fn(async () => ({ state: 'settled' })),
      },
    )).rejects.toBeInstanceOf(ProviderChannelRetryFinalizationConflictError)
  })

  it('propagates attempt failure before calling token reservation finalization', async () => {
    const error = new Error('Attempt finalization failed')
    const finalizeAttempt = vi.fn().mockRejectedValue(error)
    const finalizeTokenReservation = vi.fn(async () => ({ state: 'settled' }))

    await expect(finalizeManagedProviderChannelRetryableFailureWithTransaction(
      {} as never,
      input,
      { finalizeAttempt, finalizeTokenReservation },
    )).rejects.toBe(error)

    expect(finalizeAttempt).toHaveBeenCalledTimes(1)
    expect(finalizeTokenReservation).not.toHaveBeenCalled()
  })

  it('propagates a reservation exception without returning a receipt', async () => {
    const error = new Error('Reservation finalization failed')
    const finalizeAttempt = vi.fn(async () => ({ attemptId: input.attemptId }))
    const finalizeTokenReservation = vi.fn().mockRejectedValue(error)

    await expect(finalizeManagedProviderChannelRetryableFailureWithTransaction(
      {} as never,
      input,
      { finalizeAttempt, finalizeTokenReservation },
    )).rejects.toBe(error)

    expect(finalizeAttempt).toHaveBeenCalledTimes(1)
    expect(finalizeTokenReservation).toHaveBeenCalledTimes(1)
  })

  it.each(['pending_reconciliation', 'unknown', 'released', 'SETTLED', ''])(
    'fails closed when token reservation state is %j',
    async (state) => {
      await expect(finalizeManagedProviderChannelRetryableFailureWithTransaction(
        {} as never,
        input,
        {
          finalizeAttempt: vi.fn(async () => ({ attemptId: input.attemptId })),
          finalizeTokenReservation: vi.fn(async () => ({ state })),
        },
      )).rejects.toBeInstanceOf(ProviderChannelRetryFinalizationConflictError)
    },
  )
})

describe('Provider Channel retry finalization transaction wrapper (mocked DB)', () => {
  it('returns the receipt only after the mocked transaction commit resolves', async () => {
    const { transaction, store } = wrapperFixture()
    const commit = deferred<void>()
    const callbackFinished = deferred<Receipt>()
    const events: string[] = []
    mocks.transaction.mockImplementationOnce(async (callback) => {
      events.push('transaction started')
      const receipt = await callback(transaction)
      events.push('callback finished')
      callbackFinished.resolve(receipt)
      await commit.promise
      events.push('mock commit finished')
      return receipt
    })
    const onReceipt = vi.fn(() => { events.push('wrapper resolved') })
    const onFailure = vi.fn()
    const result = finalizeManagedProviderChannelRetryableFailure(input)
    const observed = result.then(onReceipt, onFailure)
    const candidate = await callbackFinished.promise

    expect(mocks.transaction).toHaveBeenCalledTimes(1)
    expect(mocks.createStore).toHaveBeenCalledExactlyOnceWith(transaction)
    expect(mocks.finalizeAttempt).toHaveBeenCalledExactlyOnceWith(store, {
      attemptId: input.attemptId,
      attemptIndex: input.attemptIndex,
      providerChannelId: input.channelId,
      providerRequestId: input.providerRequestId,
      requestId: input.requestId,
      upstreamCostEvidence: 'provider_reported',
    })
    expect(mocks.finalizeTokenReservation).toHaveBeenCalledExactlyOnceWith(transaction, {
      outcome: {
        actualTokens: 0,
        dispatched: true,
        kind: 'provider_rejected_before_inference',
      },
      requestId: input.tokenReservationId,
    })
    expect(onReceipt).not.toHaveBeenCalled()
    expect(onFailure).not.toHaveBeenCalled()
    expect(events).toEqual(['transaction started', 'callback finished'])

    commit.resolve(undefined)
    await expect(result).resolves.toBe(candidate)
    await observed

    expect(onReceipt).toHaveBeenCalledTimes(1)
    expect(onFailure).not.toHaveBeenCalled()
    expect(events).toEqual([
      'transaction started', 'callback finished', 'mock commit finished', 'wrapper resolved',
    ])
    expect(mayRetryManagedProviderChannel({
      expectedIdentity: {
        attemptId: input.attemptId,
        channelId: input.channelId,
        requestId: input.requestId,
      },
      previousAttemptReceipt: candidate,
    })).toBe(true)
  })

  it('propagates mocked commit failure without exposing the callback receipt', async () => {
    const { transaction } = wrapperFixture()
    const commit = deferred<void>()
    const callbackFinished = deferred<Receipt>()
    const error = new Error('Mock commit failed')
    mocks.transaction.mockImplementationOnce(async (callback) => {
      const receipt = await callback(transaction)
      callbackFinished.resolve(receipt)
      await commit.promise
      return receipt
    })
    const onReceipt = vi.fn()
    const onFailure = vi.fn()
    const result = finalizeManagedProviderChannelRetryableFailure(input)
    const observed = result.then(onReceipt, onFailure)
    const candidate = await callbackFinished.promise

    expect(candidate).toMatchObject({ durability: 'committed', attemptState: 'finalized' })
    expect(mocks.finalizeAttempt).toHaveBeenCalledTimes(1)
    expect(mocks.finalizeTokenReservation).toHaveBeenCalledTimes(1)
    expect(onReceipt).not.toHaveBeenCalled()
    expect(onFailure).not.toHaveBeenCalled()

    commit.reject(error)
    await expect(result).rejects.toBe(error)
    await observed

    expect(mocks.transaction).toHaveBeenCalledTimes(1)
    expect(onFailure).toHaveBeenCalledExactlyOnceWith(error)
    expect(onReceipt).not.toHaveBeenCalled()
  })

  it('propagates transaction rejection before its callback runs', async () => {
    const error = new Error('Mock transaction could not start')
    mocks.transaction.mockRejectedValueOnce(error)

    await expect(finalizeManagedProviderChannelRetryableFailure(input)).rejects.toBe(error)

    expect(mocks.transaction).toHaveBeenCalledTimes(1)
    expect(mocks.createStore).not.toHaveBeenCalled()
    expect(mocks.finalizeAttempt).not.toHaveBeenCalled()
    expect(mocks.finalizeTokenReservation).not.toHaveBeenCalled()
  })
})
