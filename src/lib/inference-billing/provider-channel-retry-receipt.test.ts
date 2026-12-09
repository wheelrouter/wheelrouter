import { describe, expect, it } from 'vitest'

import { mayRetryManagedProviderChannel } from './provider-channel-retry-policy'
import { buildManagedProviderChannelZeroCostReceipt } from './provider-channel-retry-receipt'

const identity = {
  requestId: 'request-1',
  attemptId: 'attempt-1',
  channelId: 'channel-1',
}

function validInput() {
  return {
    ...identity,
    tokenReservationId: 'chat:request-1:0',
    attemptFinalization: {
      attemptId: identity.attemptId,
      state: 'finalized',
      upstreamCostMicroUsd: 0,
    },
    tokenReservationFinalization: {
      actualTokens: 0,
      requestId: 'chat:request-1:0',
      state: 'settled',
    },
  }
}

describe('buildManagedProviderChannelZeroCostReceipt', () => {
  it('constructs and freezes a policy-approved zero-cost receipt', () => {
    const receipt = buildManagedProviderChannelZeroCostReceipt(validInput())

    expect(receipt).toEqual({
      schemaVersion: 1,
      durability: 'committed',
      outcome: 'retryable_failure',
      failureCategory: 'provider_rejected_before_inference',
      identity,
      dispatched: true,
      attemptState: 'finalized',
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      upstreamCostMicroUsd: 0,
      tokenReservation: {
        identity,
        state: 'settled',
        actualTokens: 0,
      },
    })
    expect(Object.isFrozen(receipt)).toBe(true)
    expect(Object.isFrozen(receipt?.identity)).toBe(true)
    expect(Object.isFrozen(receipt?.tokenReservation)).toBe(true)
    expect(mayRetryManagedProviderChannel({
      expectedIdentity: identity,
      previousAttemptReceipt: receipt,
    })).toBe(true)
  })

  it.each([
    ['attempt mismatch', () => ({ ...validInput(), attemptFinalization: { ...validInput().attemptFinalization, attemptId: 'attempt-2' } })],
    ['reservation mismatch', () => ({ ...validInput(), tokenReservationFinalization: { ...validInput().tokenReservationFinalization, requestId: 'chat:request-1:1' } })],
    ['attempt not finalized', () => ({ ...validInput(), attemptFinalization: { ...validInput().attemptFinalization, state: 'dispatched' } })],
    ['non-zero upstream cost', () => ({ ...validInput(), attemptFinalization: { ...validInput().attemptFinalization, upstreamCostMicroUsd: 1 } })],
    ['negative zero upstream cost', () => ({ ...validInput(), attemptFinalization: { ...validInput().attemptFinalization, upstreamCostMicroUsd: -0 } })],
    ['reservation not settled', () => ({ ...validInput(), tokenReservationFinalization: { ...validInput().tokenReservationFinalization, state: 'pending_reconciliation' } })],
    ['non-zero actual tokens', () => ({ ...validInput(), tokenReservationFinalization: { ...validInput().tokenReservationFinalization, actualTokens: 1 } })],
    ['negative zero actual tokens', () => ({ ...validInput(), tokenReservationFinalization: { ...validInput().tokenReservationFinalization, actualTokens: -0 } })],
  ])('fails closed for %s', (_name, createInput) => {
    expect(buildManagedProviderChannelZeroCostReceipt(createInput())).toBeNull()
  })

  it('fails closed for missing and additional fields at every boundary', () => {
    const missingInput = validInput()
    delete (missingInput as Partial<typeof missingInput>).channelId
    expect(buildManagedProviderChannelZeroCostReceipt(missingInput as never)).toBeNull()

    expect(buildManagedProviderChannelZeroCostReceipt({
      ...validInput(),
      extra: true,
    } as never)).toBeNull()
    expect(buildManagedProviderChannelZeroCostReceipt({
      ...validInput(),
      attemptFinalization: { ...validInput().attemptFinalization, extra: true },
    })).toBeNull()
    expect(buildManagedProviderChannelZeroCostReceipt({
      ...validInput(),
      tokenReservationFinalization: {
        ...validInput().tokenReservationFinalization,
        extra: true,
      },
    })).toBeNull()
  })

  it('fails closed without surfacing getters or proxy errors', () => {
    const getterInput = validInput()
    Object.defineProperty(getterInput.attemptFinalization, 'attemptId', {
      get() {
        throw new Error('private getter detail')
      },
      enumerable: true,
    })
    expect(() => buildManagedProviderChannelZeroCostReceipt(getterInput)).not.toThrow()
    expect(buildManagedProviderChannelZeroCostReceipt(getterInput)).toBeNull()

    const proxyInput = {
      ...validInput(),
      tokenReservationFinalization: new Proxy(
        validInput().tokenReservationFinalization,
        {},
      ),
    }
    expect(buildManagedProviderChannelZeroCostReceipt(proxyInput)).toBeNull()

    expect(buildManagedProviderChannelZeroCostReceipt(
      new Proxy(validInput(), {}),
    )).toBeNull()

    const throwingProxy = new Proxy(validInput(), {
      ownKeys() {
        throw new Error('private proxy detail')
      },
    })
    expect(() => buildManagedProviderChannelZeroCostReceipt(throwingProxy)).not.toThrow()
    expect(buildManagedProviderChannelZeroCostReceipt(throwingProxy)).toBeNull()
  })

  it.each([
    ['', 'attemptId'],
    ['   ', 'channelId'],
    [null, 'requestId'],
  ])('rejects invalid prevalidated identity value %j for %s', (value, key) => {
    expect(buildManagedProviderChannelZeroCostReceipt({
      ...validInput(),
      [key]: value,
    } as never)).toBeNull()
  })
})
