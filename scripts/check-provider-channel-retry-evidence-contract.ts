import { pathToFileURL } from 'node:url'

import {
  mayRetryManagedProviderChannel,
  type ManagedProviderChannelAttemptIdentity,
  type ManagedProviderChannelZeroCostReceipt,
} from '../src/lib/inference-billing/provider-channel-retry-policy'
import {
  buildManagedProviderChannelZeroCostReceipt,
} from '../src/lib/inference-billing/provider-channel-retry-receipt'

type ContractCheck = Readonly<{
  invariant: string
  passed: boolean
}>

export type ProviderChannelRetryEvidenceContractResult = Readonly<{
  checksFailed: number
  checksPassed: number
  checksTotal: number
  invariants: readonly ContractCheck[]
  passed: boolean
}>

const identity: ManagedProviderChannelAttemptIdentity = Object.freeze({
  requestId: 'contract-request',
  attemptId: 'contract-attempt',
  channelId: 'contract-channel',
})
const tokenReservationId = 'contract-reservation'

export function checkProviderChannelRetryEvidenceContract(): ProviderChannelRetryEvidenceContractResult {
  const receipt = buildManagedProviderChannelZeroCostReceipt({
    attemptFinalization: {
      attemptId: identity.attemptId,
      state: 'finalized',
      upstreamCostMicroUsd: 0,
    },
    attemptId: identity.attemptId,
    channelId: identity.channelId,
    requestId: identity.requestId,
    tokenReservationFinalization: {
      actualTokens: 0,
      requestId: tokenReservationId,
      state: 'settled',
    },
    tokenReservationId,
  })

  const checks: ContractCheck[] = [
    check('complete_evidence_authorizes_retry', Boolean(
      receipt && authorizes(receipt),
    )),
  ]

  if (receipt) {
    checks.push(
      denyMutation('committed_evidence_required', receipt, {
        durability: 'pending',
      }),
      denyMutation('finalized_attempt_required', receipt, {
        attemptState: 'pending_reconciliation',
      }),
      denyMutation('zero_prompt_tokens_required', receipt, {
        promptTokens: 1,
      }),
      denyMutation('zero_completion_tokens_required', receipt, {
        completionTokens: 1,
      }),
      denyMutation('zero_total_tokens_required', receipt, {
        totalTokens: 1,
      }),
      denyMutation('zero_upstream_cost_required', receipt, {
        upstreamCostMicroUsd: 1,
      }),
      denyReservationMutation('settled_reservation_required', receipt, {
        state: 'pending_reconciliation',
      }),
      denyReservationMutation('zero_reserved_tokens_required', receipt, {
        actualTokens: 1,
      }),
      denyMutation('exact_attempt_identity_required', receipt, {
        identity: { ...receipt.identity, attemptId: 'different-attempt' },
      }),
      denyReservationMutation('exact_reservation_identity_required', receipt, {
        identity: {
          ...receipt.tokenReservation.identity,
          channelId: 'different-channel',
        },
      }),
    )
  }

  const checksPassed = checks.filter((item) => item.passed).length
  return Object.freeze({
    checksFailed: checks.length - checksPassed,
    checksPassed,
    checksTotal: checks.length,
    invariants: Object.freeze(checks),
    passed: checksPassed === checks.length && checks.length === 11,
  })
}

export function serializeProviderChannelRetryEvidenceContract(
  result: ProviderChannelRetryEvidenceContractResult,
) {
  return {
    checks_failed: result.checksFailed,
    checks_passed: result.checksPassed,
    checks_total: result.checksTotal,
    database_operations: 0,
    invariants: result.invariants,
    mode: 'offline',
    network_operations: 0,
    object: 'provider_channel_retry_evidence_contract',
    passed: result.passed,
    provider_operations: 0,
  }
}

function authorizes(receipt: unknown) {
  return mayRetryManagedProviderChannel({
    expectedIdentity: identity,
    previousAttemptReceipt: receipt,
  })
}

function check(invariant: string, passed: boolean): ContractCheck {
  return Object.freeze({ invariant, passed })
}

function denyMutation(
  invariant: string,
  receipt: ManagedProviderChannelZeroCostReceipt,
  mutation: Readonly<Record<string, unknown>>,
) {
  return check(invariant, !authorizes({ ...receipt, ...mutation }))
}

function denyReservationMutation(
  invariant: string,
  receipt: ManagedProviderChannelZeroCostReceipt,
  mutation: Readonly<Record<string, unknown>>,
) {
  return denyMutation(invariant, receipt, {
    tokenReservation: { ...receipt.tokenReservation, ...mutation },
  })
}

function main() {
  const result = checkProviderChannelRetryEvidenceContract()
  process.stdout.write(
    `${JSON.stringify(serializeProviderChannelRetryEvidenceContract(result))}\n`,
  )
  if (!result.passed) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
