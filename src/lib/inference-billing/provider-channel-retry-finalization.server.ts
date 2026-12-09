import { db } from '#/db'
import {
  finalizeApiKeyTokenReservationWithTransaction,
} from '#/lib/api-key-token-limit.server'
import {
  createDrizzleLifecycleStore,
  finalizeInferenceBillingAttemptAtZeroCostWithStore,
} from './non-streaming-persistence.server'
import {
  buildManagedProviderChannelZeroCostReceipt,
} from './provider-channel-retry-receipt'

type RetryFinalizationTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0]

export type FinalizeManagedProviderChannelRetryableFailureInput = Readonly<{
  attemptId: string
  attemptIndex: number
  channelId: string
  providerRequestId?: string | null
  requestId: string
  tokenReservationId: string
}>

type RetryFinalizationDependencies = Readonly<{
  finalizeAttempt(
    transaction: RetryFinalizationTransaction,
    input: FinalizeManagedProviderChannelRetryableFailureInput,
  ): Promise<{ attemptId: string }>
  finalizeTokenReservation(
    transaction: RetryFinalizationTransaction,
    input: FinalizeManagedProviderChannelRetryableFailureInput,
  ): Promise<{ state: string }>
}>

const defaultDependencies: RetryFinalizationDependencies = {
  finalizeAttempt: (transaction, input) =>
    finalizeInferenceBillingAttemptAtZeroCostWithStore(
      createDrizzleLifecycleStore(transaction),
      {
        attemptId: input.attemptId,
        attemptIndex: input.attemptIndex,
        providerChannelId: input.channelId,
        providerRequestId: input.providerRequestId,
        requestId: input.requestId,
        upstreamCostEvidence: 'provider_reported',
      },
    ),
  finalizeTokenReservation: (transaction, input) =>
    finalizeApiKeyTokenReservationWithTransaction(transaction, {
      outcome: {
        actualTokens: 0,
        dispatched: true,
        kind: 'provider_rejected_before_inference',
      },
      requestId: input.tokenReservationId,
    }),
}

export class ProviderChannelRetryFinalizationConflictError extends Error {
  readonly code = 'provider_channel_retry_finalization_conflict'

  constructor() {
    super('Provider Channel retry evidence could not be finalized atomically.')
    this.name = 'ProviderChannelRetryFinalizationConflictError'
  }
}

export async function finalizeManagedProviderChannelRetryableFailure(
  input: FinalizeManagedProviderChannelRetryableFailureInput,
) {
  return db.transaction((transaction) =>
    finalizeManagedProviderChannelRetryableFailureWithTransaction(
      transaction,
      input,
    ),
  )
}

export async function finalizeManagedProviderChannelRetryableFailureWithTransaction(
  transaction: RetryFinalizationTransaction,
  input: FinalizeManagedProviderChannelRetryableFailureInput,
  dependencies: RetryFinalizationDependencies = defaultDependencies,
) {
  const attempt = await dependencies.finalizeAttempt(transaction, input)
  const reservation = await dependencies.finalizeTokenReservation(
    transaction,
    input,
  )
  if (reservation.state !== 'settled') {
    throw new ProviderChannelRetryFinalizationConflictError()
  }

  const receipt = buildManagedProviderChannelZeroCostReceipt({
    attemptFinalization: {
      attemptId: attempt.attemptId,
      state: 'finalized',
      upstreamCostMicroUsd: 0,
    },
    attemptId: input.attemptId,
    channelId: input.channelId,
    requestId: input.requestId,
    tokenReservationFinalization: {
      actualTokens: 0,
      requestId: input.tokenReservationId,
      state: reservation.state,
    },
    tokenReservationId: input.tokenReservationId,
  })
  if (!receipt) throw new ProviderChannelRetryFinalizationConflictError()
  return receipt
}
