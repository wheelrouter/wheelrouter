import { createHash, randomBytes } from 'node:crypto'
import { types as nodeTypes } from 'node:util'

import { STRIPE_TEST_ACCEPTANCE_LIMITS } from './stripe-test-acceptance-scope'

export const STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_SCHEMA =
  'ai_gateway.stripe_test_acceptance_bootstrap.v1' as const
export const STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_AUTHORIZATION =
  'AUTHORIZE STRIPE TEST BOOTSTRAP PREPARATION ONLY - NO NETWORK, NO STRIPE OPERATION, NO DATABASE WRITE, NO CONFIG ENABLEMENT' as const

const INPUT_FIELDS = [
  'enabled',
  'authorization',
  'environment',
  'account_ref',
  'workspace_ref',
  'customer_ref',
  'payment_method_ref',
  'threshold_micro_usd',
  'amount_micro_usd',
  'window_starts_at',
  'window_ends_at',
  'now',
  'operator',
  'rollback_owner',
  'reviewed_application_revision',
  'currency',
  'starting_balance_micro_usd',
  'authorization_ref',
  'evidence_destination_ref',
  'rollback_result',
] as const
const REFERENCE_PATTERNS = {
  account: /^agw:stripe:test:account:v1:[a-z2-7]{16,64}$/,
  customer: /^agw:stripe:test:customer:v1:[a-z2-7]{16,64}$/,
  paymentMethod: /^agw:stripe:test:payment-method:v1:[a-z2-7]{16,64}$/,
  workspace: /^agw:workspace:test:v1:[a-z2-7]{16,64}$/,
} as const
const REVISION_PATTERN = /^[a-f0-9]{40}$/
const AUTHORIZATION_REF_PATTERN = /^task:authorization:v1:[a-z2-7]{16,64}$/
const EVIDENCE_DESTINATION_PATTERN =
  /^artifact:stripe-test:v1:[a-z2-7]{16,64}$/
const ACTOR_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ._:@/-]{2,127}$/
const UTC_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
const FORBIDDEN_VALUE_PATTERN =
  /(?:\b(?:sk|pk|rk)_(?:test|live)_[A-Za-z0-9]|\bwhsec_|\bcard_|https?:\/\/|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\d(?:[ -]?\d){11,18}|(?:offline|fixture|simulation|synthetic))/i
const PLACEHOLDER_PATTERN =
  /(?:change-?me|example|placeholder|replace-?me|todo|pending)/i

export const STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES = Object.freeze({
  inputInvalid: 'stripe_test_bootstrap_input_invalid',
  fieldsInvalid: 'stripe_test_bootstrap_fields_invalid',
  disabled: 'stripe_test_bootstrap_disabled',
  authorizationInvalid: 'stripe_test_bootstrap_authorization_invalid',
  environmentInvalid: 'stripe_test_bootstrap_environment_invalid',
  referencesInvalid: 'stripe_test_bootstrap_references_invalid',
  moneyInvalid: 'stripe_test_bootstrap_money_invalid',
  windowInvalid: 'stripe_test_bootstrap_window_invalid',
  actorsInvalid: 'stripe_test_bootstrap_actors_invalid',
  nonceInvalid: 'stripe_test_bootstrap_nonce_invalid',
  revisionInvalid: 'stripe_test_bootstrap_revision_invalid',
  scopeBindingInvalid: 'stripe_test_bootstrap_scope_binding_invalid',
} as const)

type BootstrapIssue =
  (typeof STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES)[keyof typeof STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES]
type SafeRecord = Record<string, unknown>

export type StripeTestAcceptanceBootstrapResult =
  | Readonly<{
      accepted: true
      issues: readonly []
      plan: Readonly<{
        schema: typeof STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_SCHEMA
        status: 'prepared_not_executed'
        executable: false
        acceptance_completed: false
        off_session_eligible: false
        environment_claimed: 'test'
        environment_verified: false
        stripe_operations_performed: false
        network_operations: false
        database_operations: false
        configuration_mutations: false
        authorization_verified: false
        revision_verified: false
        rollback_verified: false
        prepared_ref: string
        scope_digest: string
        references: Readonly<{
          account: '[redacted]'
          workspace: '[redacted]'
          customer: '[redacted]'
          payment_method: '[redacted]'
        }>
        blockers: readonly [
          'stripe_mode_unverified',
          'stripe_relationships_unverified',
          'saved_card_consent_unverified',
          'acceptance_not_completed',
          'current_task_authorization_unverified',
          'auto_top_up_disabled_unverified',
        ]
        reviewed_application_revision: string
        currency: 'usd'
        starting_balance_micro_usd: number
        expected_post_top_up_balance_micro_usd: number
        authorization_ref: '[redacted]'
        evidence_destination_ref: '[redacted]'
        rollback_result: 'not_run'
        threshold_micro_usd: number
        amount_micro_usd: number
        window: Readonly<{ starts_at: string; ends_at: string }>
        operator: '[redacted]'
        rollback_owner: '[redacted]'
      }>
    }>
  | Readonly<{ accepted: false; issues: readonly BootstrapIssue[]; plan: null }>

function readOrdinaryRecord(input: unknown): SafeRecord | null {
  if (
    typeof input !== 'object' ||
    input === null ||
    Array.isArray(input) ||
    nodeTypes.isProxy(input)
  ) {
    return null
  }
  try {
    const prototype = Reflect.getPrototypeOf(input)
    if (prototype !== Object.prototype && prototype !== null) return null
    const keys = Reflect.ownKeys(input)
    if (keys.some((key) => typeof key !== 'string')) return null
    const descriptors = Object.getOwnPropertyDescriptors(input)
    const record: SafeRecord = Object.create(null) as SafeRecord
    for (const key of keys) {
      if (typeof key !== 'string') return null
      const descriptor = descriptors[key]
      if (!descriptor?.enumerable || !('value' in descriptor)) return null
      record[key] = descriptor.value
    }
    return record
  } catch {
    return null
  }
}

function parseUtc(value: unknown) {
  if (typeof value !== 'string' || !UTC_TIMESTAMP_PATTERN.test(value)) return null
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().replace('.000Z', 'Z') === value
    ? timestamp
    : null
}

function boundedInteger(value: unknown, min: number, max: number) {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= min &&
    value <= max
  )
}

function safeActor(value: unknown) {
  return (
    typeof value === 'string' &&
    value === value.trim() &&
    ACTOR_PATTERN.test(value) &&
    !FORBIDDEN_VALUE_PATTERN.test(value) &&
    !PLACEHOLDER_PATTERN.test(value)
  )
}

function safeReference(value: unknown, pattern: RegExp) {
  return (
    typeof value === 'string' &&
    value === value.trim() &&
    pattern.test(value) &&
    !FORBIDDEN_VALUE_PATTERN.test(value)
  )
}

function rejected(issues: readonly BootstrapIssue[]): StripeTestAcceptanceBootstrapResult {
  return Object.freeze({
    accepted: false,
    issues: Object.freeze([...issues]),
    plan: null,
  })
}

export function createStripeTestAcceptanceBootstrap(
  input: unknown,
  options: { nonce?: () => string } = {},
): StripeTestAcceptanceBootstrapResult {
  const candidate = readOrdinaryRecord(input)
  if (!candidate) {
    return rejected([STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES.inputInvalid])
  }
  if (
    Object.keys(candidate).length !== INPUT_FIELDS.length ||
    INPUT_FIELDS.some((field) => !Object.hasOwn(candidate, field))
  ) {
    return rejected([STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES.fieldsInvalid])
  }

  const issues: BootstrapIssue[] = []
  if (candidate.enabled !== true) {
    issues.push(STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES.disabled)
  }
  if (candidate.authorization !== STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_AUTHORIZATION) {
    issues.push(STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES.authorizationInvalid)
  }
  if (candidate.environment !== 'test') {
    issues.push(STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES.environmentInvalid)
  }
  const referencesValid =
    safeReference(candidate.account_ref, REFERENCE_PATTERNS.account) &&
    safeReference(candidate.workspace_ref, REFERENCE_PATTERNS.workspace) &&
    safeReference(candidate.customer_ref, REFERENCE_PATTERNS.customer) &&
    safeReference(
      candidate.payment_method_ref,
      REFERENCE_PATTERNS.paymentMethod,
    )
  if (!referencesValid) {
    issues.push(STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES.referencesInvalid)
  }

  const threshold = candidate.threshold_micro_usd
  const amount = candidate.amount_micro_usd
  if (
    !boundedInteger(
      threshold,
      STRIPE_TEST_ACCEPTANCE_LIMITS.thresholdMicroUsd.min,
      STRIPE_TEST_ACCEPTANCE_LIMITS.thresholdMicroUsd.max,
    ) ||
    !boundedInteger(
      amount,
      STRIPE_TEST_ACCEPTANCE_LIMITS.amountMicroUsd.min,
      STRIPE_TEST_ACCEPTANCE_LIMITS.amountMicroUsd.max,
    ) ||
    (typeof amount === 'number' && amount % 10_000 !== 0)
  ) {
    issues.push(STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES.moneyInvalid)
  }

  const startsAt = parseUtc(candidate.window_starts_at)
  const endsAt = parseUtc(candidate.window_ends_at)
  const now = parseUtc(candidate.now)
  if (
    startsAt === null ||
    endsAt === null ||
    now === null ||
    startsAt >= endsAt ||
    endsAt - startsAt > STRIPE_TEST_ACCEPTANCE_LIMITS.maxWindowMilliseconds ||
    now < startsAt ||
    now > endsAt
  ) {
    issues.push(STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES.windowInvalid)
  }
  if (!safeActor(candidate.operator) || !safeActor(candidate.rollback_owner)) {
    issues.push(STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES.actorsInvalid)
  }
  if (
    typeof candidate.reviewed_application_revision !== 'string' ||
    !REVISION_PATTERN.test(candidate.reviewed_application_revision)
  ) {
    issues.push(STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES.revisionInvalid)
  }
  const startingBalance =
    typeof candidate.starting_balance_micro_usd === 'number'
      ? candidate.starting_balance_micro_usd
      : Number.NaN
  const expectedPostTopUpBalance =
    typeof startingBalance === 'number' && typeof amount === 'number'
      ? startingBalance + amount
      : Number.NaN
  if (
    candidate.currency !== 'usd' ||
    !boundedInteger(
      startingBalance,
      STRIPE_TEST_ACCEPTANCE_LIMITS.thresholdMicroUsd.min,
      STRIPE_TEST_ACCEPTANCE_LIMITS.thresholdMicroUsd.max,
    ) ||
    typeof threshold !== 'number' ||
    startingBalance > threshold ||
    !Number.isSafeInteger(expectedPostTopUpBalance) ||
    expectedPostTopUpBalance <= threshold ||
    !safeReference(candidate.authorization_ref, AUTHORIZATION_REF_PATTERN) ||
    !safeReference(
      candidate.evidence_destination_ref,
      EVIDENCE_DESTINATION_PATTERN,
    ) ||
    candidate.rollback_result !== 'not_run'
  ) {
    issues.push(STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES.scopeBindingInvalid)
  }
  if (issues.length > 0) return rejected(issues)

  let nonce: string
  try {
    nonce = options.nonce?.() ?? randomBytes(16).toString('hex')
  } catch {
    return rejected([STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES.nonceInvalid])
  }
  if (!/^[a-f0-9]{32}$/.test(nonce)) {
    return rejected([STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_ISSUES.nonceInvalid])
  }

  const preparedRef = `stripe:test:prepared:saved-card-off-session:v1:${nonce}`
  const scopeDigest = `sha256:${createHash('sha256')
    .update(
      JSON.stringify({
        account_ref: candidate.account_ref,
        amount_micro_usd: amount,
        authorization_ref: candidate.authorization_ref,
        currency: candidate.currency,
        customer_ref: candidate.customer_ref,
        evidence_destination_ref: candidate.evidence_destination_ref,
        evaluated_at: candidate.now,
        operator: candidate.operator,
        payment_method_ref: candidate.payment_method_ref,
        reviewed_application_revision: candidate.reviewed_application_revision,
        rollback_result: candidate.rollback_result,
        rollback_owner: candidate.rollback_owner,
        schema: STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_SCHEMA,
        environment: 'test',
        purpose: 'saved-card-off-session',
        starting_balance_micro_usd: startingBalance,
        threshold_micro_usd: threshold,
        window_ends_at: candidate.window_ends_at,
        window_starts_at: candidate.window_starts_at,
        workspace_ref: candidate.workspace_ref,
      }),
    )
    .digest('hex')}`

  return Object.freeze({
    accepted: true,
    issues: Object.freeze([] as const),
    plan: Object.freeze({
      schema: STRIPE_TEST_ACCEPTANCE_BOOTSTRAP_SCHEMA,
      status: 'prepared_not_executed',
      executable: false,
      acceptance_completed: false,
      off_session_eligible: false,
      environment_claimed: 'test',
      environment_verified: false,
      stripe_operations_performed: false,
      network_operations: false,
      database_operations: false,
      configuration_mutations: false,
      authorization_verified: false,
      revision_verified: false,
      rollback_verified: false,
      prepared_ref: preparedRef,
      scope_digest: scopeDigest,
      references: Object.freeze({
        account: '[redacted]',
        workspace: '[redacted]',
        customer: '[redacted]',
        payment_method: '[redacted]',
      }),
      blockers: Object.freeze([
        'stripe_mode_unverified',
        'stripe_relationships_unverified',
        'saved_card_consent_unverified',
        'acceptance_not_completed',
        'current_task_authorization_unverified',
        'auto_top_up_disabled_unverified',
      ] as const),
      reviewed_application_revision:
        candidate.reviewed_application_revision as string,
      currency: 'usd',
      starting_balance_micro_usd: startingBalance as number,
      expected_post_top_up_balance_micro_usd: expectedPostTopUpBalance,
      authorization_ref: '[redacted]',
      evidence_destination_ref: '[redacted]',
      rollback_result: 'not_run',
      threshold_micro_usd: threshold as number,
      amount_micro_usd: amount as number,
      window: Object.freeze({
        starts_at: candidate.window_starts_at as string,
        ends_at: candidate.window_ends_at as string,
      }),
      operator: '[redacted]',
      rollback_owner: '[redacted]',
    }),
  })
}
