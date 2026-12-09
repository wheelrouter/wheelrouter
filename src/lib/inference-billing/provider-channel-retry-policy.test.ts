import { describe, expect, it } from 'vitest'

import {
  MANAGED_PROVIDER_CHANNEL_RETRYABLE_FAILURE_CATEGORY,
  mayRetryManagedProviderChannel,
  type ManagedProviderChannelRetryPolicyInput,
  type ManagedProviderChannelZeroCostReceipt,
} from './provider-channel-retry-policy'

function createIdentity() {
  return { requestId: 'request-1', attemptId: 'attempt-1', channelId: 'channel-1' }
}

function createReceipt(): ManagedProviderChannelZeroCostReceipt {
  return {
    schemaVersion: 1,
    durability: 'committed',
    outcome: 'retryable_failure',
    failureCategory: MANAGED_PROVIDER_CHANNEL_RETRYABLE_FAILURE_CATEGORY,
    identity: createIdentity(),
    dispatched: true,
    attemptState: 'finalized',
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    upstreamCostMicroUsd: 0,
    tokenReservation: {
      identity: createIdentity(),
      state: 'settled',
      actualTokens: 0,
    },
  }
}

function createInput(): ManagedProviderChannelRetryPolicyInput {
  return { expectedIdentity: createIdentity(), previousAttemptReceipt: createReceipt() }
}

function decide(input: unknown): boolean {
  return mayRetryManagedProviderChannel(input as ManagedProviderChannelRetryPolicyInput)
}

describe('managed Provider Channel retry policy', () => {
  it('allows only an explicitly committed, finalized, zero-cost retryable failure', () => {
    expect(decide(createInput())).toBe(true)
  })

  it.each([
    ['schemaVersion', 2],
    ['durability', 'pending'],
    ['outcome', 'success'],
    ['outcome', 'unknown_cost'],
    ['failureCategory', 'transport_error'],
    ['failureCategory', 'cancelled'],
    ['failureCategory', 'timeout'],
    ['dispatched', false],
    ['attemptState', 'pending_reconciliation'],
    ['attemptState', 'open'],
    ['promptTokens', 1],
    ['completionTokens', 1],
    ['totalTokens', 1],
    ['upstreamCostMicroUsd', 1],
  ])('denies unsafe receipt field %s=%s', (field, value) => {
    expect(decide({
      ...createInput(),
      previousAttemptReceipt: { ...createReceipt(), [field]: value },
    })).toBe(false)
  })

  it.each([
    ['state', 'reserved'],
    ['state', 'released'],
    ['state', 'pending_reconciliation'],
    ['actualTokens', 1],
    ['actualTokens', null],
  ])('denies an unsafe token reservation field %s=%s', (field, value) => {
    const receipt = createReceipt()
    expect(decide({
      ...createInput(),
      previousAttemptReceipt: {
        ...receipt,
        tokenReservation: { ...receipt.tokenReservation, [field]: value },
      },
    })).toBe(false)
  })

  it.each(['requestId', 'attemptId', 'channelId'] as const)(
    'denies a mismatched receipt %s',
    (field) => {
      const receipt = createReceipt()
      expect(decide({
        ...createInput(),
        previousAttemptReceipt: {
          ...receipt,
          identity: { ...receipt.identity, [field]: 'different' },
        },
      })).toBe(false)
    },
  )

  it.each(['requestId', 'attemptId', 'channelId'] as const)(
    'denies a mismatched reservation %s',
    (field) => {
      const receipt = createReceipt()
      expect(decide({
        ...createInput(),
        previousAttemptReceipt: {
          ...receipt,
          tokenReservation: {
            ...receipt.tokenReservation,
            identity: { ...receipt.tokenReservation.identity, [field]: 'different' },
          },
        },
      })).toBe(false)
    },
  )

  it('denies missing, extra, malformed, and non-finite evidence', () => {
    const receipt = createReceipt()
    const { totalTokens: _omitted, ...missingField } = receipt
    for (const previousAttemptReceipt of [
      null,
      undefined,
      [],
      'receipt',
      missingField,
      { ...receipt, extraEvidence: true },
      { ...receipt, upstreamCostMicroUsd: Number.NaN },
      { ...receipt, promptTokens: -0 },
      { ...receipt, identity: { ...receipt.identity, requestId: ' ' } },
      { ...receipt, tokenReservation: null },
    ]) {
      expect(decide({ ...createInput(), previousAttemptReceipt })).toBe(false)
    }
  })

  it('fails closed for getters and throwing proxies without leaking their errors', () => {
    const getterReceipt = createReceipt() as unknown as Record<string, unknown>
    Object.defineProperty(getterReceipt, 'upstreamCostMicroUsd', {
      enumerable: true,
      get: () => 0,
    })
    expect(decide({ ...createInput(), previousAttemptReceipt: getterReceipt })).toBe(false)

    const throwingInput = new Proxy({}, {
      ownKeys() {
        throw new Error('private upstream detail')
      },
    })
    expect(decide(throwingInput)).toBe(false)
  })

  it('denies getter-backed expected identity and does not invoke the getter', () => {
    let invoked = false
    const expectedIdentity = createIdentity() as Record<string, unknown>
    Object.defineProperty(expectedIdentity, 'channelId', {
      enumerable: true,
      get() {
        invoked = true
        return 'channel-1'
      },
    })

    expect(decide({ ...createInput(), expectedIdentity })).toBe(false)
    expect(invoked).toBe(false)
  })
})
