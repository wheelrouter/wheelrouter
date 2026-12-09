export const MANAGED_PROVIDER_CHANNEL_RETRYABLE_FAILURE_CATEGORY =
  'provider_rejected_before_inference' as const

export type ManagedProviderChannelAttemptIdentity = Readonly<{
  requestId: string
  attemptId: string
  channelId: string
}>

export type ManagedProviderChannelZeroCostReceipt = Readonly<{
  schemaVersion: 1
  durability: 'committed'
  outcome: 'retryable_failure'
  failureCategory: typeof MANAGED_PROVIDER_CHANNEL_RETRYABLE_FAILURE_CATEGORY
  identity: ManagedProviderChannelAttemptIdentity
  dispatched: true
  attemptState: 'finalized'
  promptTokens: 0
  completionTokens: 0
  totalTokens: 0
  upstreamCostMicroUsd: 0
  tokenReservation: Readonly<{
    identity: ManagedProviderChannelAttemptIdentity
    state: 'settled'
    actualTokens: 0
  }>
}>

export type ManagedProviderChannelRetryPolicyInput = Readonly<{
  expectedIdentity: ManagedProviderChannelAttemptIdentity
  previousAttemptReceipt: unknown
}>

const inputKeys = ['expectedIdentity', 'previousAttemptReceipt'] as const
const identityKeys = ['requestId', 'attemptId', 'channelId'] as const
const receiptKeys = [
  'schemaVersion',
  'durability',
  'outcome',
  'failureCategory',
  'identity',
  'dispatched',
  'attemptState',
  'promptTokens',
  'completionTokens',
  'totalTokens',
  'upstreamCostMicroUsd',
  'tokenReservation',
] as const
const reservationKeys = ['identity', 'state', 'actualTokens'] as const

/**
 * Allows another platform-funded channel attempt only from a complete,
 * committed zero-cost receipt. Invalid or hostile runtime input is denied.
 */
export function mayRetryManagedProviderChannel(input: ManagedProviderChannelRetryPolicyInput): boolean {
  try {
    const policy = readExactDataObject(input, inputKeys)
    const expectedIdentity = readIdentity(policy.expectedIdentity)
    const receipt = readExactDataObject(policy.previousAttemptReceipt, receiptKeys)
    const receiptIdentity = readIdentity(receipt.identity)
    const reservation = readExactDataObject(receipt.tokenReservation, reservationKeys)
    const reservationIdentity = readIdentity(reservation.identity)

    return receipt.schemaVersion === 1
      && receipt.durability === 'committed'
      && receipt.outcome === 'retryable_failure'
      && receipt.failureCategory === MANAGED_PROVIDER_CHANNEL_RETRYABLE_FAILURE_CATEGORY
      && receipt.dispatched === true
      && receipt.attemptState === 'finalized'
      && Object.is(receipt.promptTokens, 0)
      && Object.is(receipt.completionTokens, 0)
      && Object.is(receipt.totalTokens, 0)
      && Object.is(receipt.upstreamCostMicroUsd, 0)
      && reservation.state === 'settled'
      && Object.is(reservation.actualTokens, 0)
      && identitiesMatch(expectedIdentity, receiptIdentity)
      && identitiesMatch(expectedIdentity, reservationIdentity)
  } catch {
    return false
  }
}

function readIdentity(value: unknown): Record<(typeof identityKeys)[number], unknown> {
  const identity = readExactDataObject(value, identityKeys)
  for (const key of identityKeys) {
    if (typeof identity[key] !== 'string' || identity[key].trim().length === 0) {
      throw new Error('Invalid identity.')
    }
  }
  return identity
}

function identitiesMatch(
  expected: Record<(typeof identityKeys)[number], unknown>,
  actual: Record<(typeof identityKeys)[number], unknown>,
): boolean {
  return identityKeys.every((key) => expected[key] === actual[key])
}

function readExactDataObject<const Key extends string>(
  value: unknown,
  expectedKeys: readonly Key[],
): Record<Key, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Expected an object.')
  }

  const keys = Reflect.ownKeys(value)
  if (keys.length !== expectedKeys.length || keys.some(
    (key) => typeof key !== 'string' || !expectedKeys.includes(key as Key),
  )) {
    throw new Error('Unexpected object shape.')
  }

  const result = Object.create(null) as Record<Key, unknown>
  for (const key of expectedKeys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || !('value' in descriptor)) {
      throw new Error('Accessors are not accepted.')
    }
    result[key] = descriptor.value
  }
  return result
}
