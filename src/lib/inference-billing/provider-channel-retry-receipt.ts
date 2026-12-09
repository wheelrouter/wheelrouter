import {
  MANAGED_PROVIDER_CHANNEL_RETRYABLE_FAILURE_CATEGORY,
  type ManagedProviderChannelAttemptIdentity,
  type ManagedProviderChannelZeroCostReceipt,
} from './provider-channel-retry-policy'

export type ManagedProviderChannelAttemptFinalizationResult = Readonly<{
  attemptId: string
  state: 'finalized'
  upstreamCostMicroUsd: 0
}>

export type ManagedProviderChannelTokenReservationFinalizationResult = Readonly<{
  actualTokens: 0
  requestId: string
  state: 'settled'
}>

export type BuildManagedProviderChannelZeroCostReceiptInput = Readonly<{
  attemptFinalization: unknown
  attemptId: string
  channelId: string
  requestId: string
  tokenReservationId: string
  tokenReservationFinalization: unknown
}>

const inputKeys = [
  'attemptFinalization',
  'attemptId',
  'channelId',
  'requestId',
  'tokenReservationId',
  'tokenReservationFinalization',
] as const
const attemptFinalizationKeys = ['attemptId', 'state', 'upstreamCostMicroUsd'] as const
const tokenReservationFinalizationKeys = ['actualTokens', 'requestId', 'state'] as const

/**
 * Constructs retry authorization evidence only from exact, committed zero-cost
 * finalization results. Runtime boundary violations are denied without leaking
 * errors from hostile values.
 */
export function buildManagedProviderChannelZeroCostReceipt(
  input: BuildManagedProviderChannelZeroCostReceiptInput,
): ManagedProviderChannelZeroCostReceipt | null {
  try {
    const value = readExactDataObject(input, inputKeys)
    const identity = readIdentity(value)
    const tokenReservationId = readNonEmptyString(value.tokenReservationId)
    const attempt = readExactDataObject(
      value.attemptFinalization,
      attemptFinalizationKeys,
    )
    const reservation = readExactDataObject(
      value.tokenReservationFinalization,
      tokenReservationFinalizationKeys,
    )

    // A transparent Proxy can mimic descriptors and keys, but structured clone
    // rejects Proxy objects. Run this only after rejecting accessors.
    structuredClone(input)

    if (
      attempt.attemptId !== identity.attemptId
      || attempt.state !== 'finalized'
      || !Object.is(attempt.upstreamCostMicroUsd, 0)
      || reservation.requestId !== tokenReservationId
      || reservation.state !== 'settled'
      || !Object.is(reservation.actualTokens, 0)
    ) {
      return null
    }

    const frozenIdentity = Object.freeze({ ...identity })
    const tokenReservation = Object.freeze({
      identity: frozenIdentity,
      state: 'settled' as const,
      actualTokens: 0 as const,
    })

    return Object.freeze({
      schemaVersion: 1,
      durability: 'committed',
      outcome: 'retryable_failure',
      failureCategory: MANAGED_PROVIDER_CHANNEL_RETRYABLE_FAILURE_CATEGORY,
      identity: frozenIdentity,
      dispatched: true,
      attemptState: 'finalized',
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      upstreamCostMicroUsd: 0,
      tokenReservation,
    })
  } catch {
    return null
  }
}

function readIdentity(
  value: Record<(typeof inputKeys)[number], unknown>,
): ManagedProviderChannelAttemptIdentity {
  const identity = {
    requestId: readNonEmptyString(value.requestId),
    attemptId: readNonEmptyString(value.attemptId),
    channelId: readNonEmptyString(value.channelId),
  }
  return identity
}

function readNonEmptyString(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError('Invalid retry receipt identity.')
  }
  return value
}

function readExactDataObject<const Key extends string>(
  value: unknown,
  expectedKeys: readonly Key[],
): Record<Key, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError('Invalid retry receipt evidence.')
  }

  const keys = Reflect.ownKeys(value)
  if (
    keys.length !== expectedKeys.length
    || keys.some((key) => typeof key !== 'string' || !expectedKeys.includes(key as Key))
  ) {
    throw new TypeError('Invalid retry receipt evidence shape.')
  }

  const result = Object.create(null) as Record<Key, unknown>
  for (const key of expectedKeys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || !('value' in descriptor)) {
      throw new TypeError('Retry receipt evidence must contain only data properties.')
    }
    result[key] = descriptor.value
  }
  return result
}
