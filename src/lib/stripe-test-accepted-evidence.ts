import { createHash } from 'node:crypto'
import { types as nodeTypes } from 'node:util'

import { STRIPE_TEST_ACCEPTANCE_LIMITS } from './stripe-test-acceptance-scope'

export const STRIPE_TEST_ACCEPTED_EVIDENCE_SCHEMA =
  'ai_gateway.stripe_test_accepted_evidence.v1' as const
const SUBJECT_DIGEST_DOMAIN =
  'ai-gateway/stripe-test-accepted-evidence/subject/v1'

const INPUT_FIELDS = [
  'schema', 'stage', 'environment', 'capability', 'evidence_origin', 'synthetic',
  'evidence_id', 'preparation_scope_digest',
  'account_ref', 'workspace_ref', 'customer_ref', 'payment_method_ref',
  'reviewed_application_revision', 'executed_application_revision',
  'environment_verified', 'account_verified',
  'customer_payment_method_relationship_verified', 'saved_card_consent_verified',
  'livemode', 'checkout_result', 'save_card_result', 'off_session_charge_result',
  'order_attribution_verified', 'ledger_attribution_verified',
  'idempotent_replay_verified', 'concurrency_verified', 'recovery_verified',
  'rollback_result',
  'acceptance_completed', 'currency', 'threshold_micro_usd',
  'starting_balance_micro_usd', 'top_up_amount_micro_usd',
  'ending_balance_micro_usd', 'authorization_window_starts_at',
  'authorization_window_ends_at', 'completed_at', 'expires_at', 'operator_ref',
  'reviewer_ref', 'rollback_owner_ref', 'authorization_ref',
  'evidence_destination_ref', 'subject_digest',
] as const

const REFERENCE_PATTERNS = {
  account: /^agw:stripe:test:account:v1:[a-z2-7]{16,64}$/,
  workspace: /^agw:workspace:test:v1:[a-z2-7]{16,64}$/,
  customer: /^agw:stripe:test:customer:v1:[a-z2-7]{16,64}$/,
  paymentMethod: /^agw:stripe:test:payment-method:v1:[a-z2-7]{16,64}$/,
  operator: /^actor:operator:v1:[a-z2-7]{16,64}$/,
  reviewer: /^actor:reviewer:v1:[a-z2-7]{16,64}$/,
  rollbackOwner: /^actor:rollback:v1:[a-z2-7]{16,64}$/,
  authorization: /^task:authorization:v1:[a-z2-7]{16,64}$/,
  evidenceDestination: /^artifact:stripe-test:v1:[a-z2-7]{16,64}$/,
  evidenceId: /^stripe:test:evidence:v1:[a-z2-7]{24,52}$/,
} as const
const REVISION = /^[a-f0-9]{40}$/
const DIGEST = /^sha256:[a-f0-9]{64}$/
const UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
const MAX_VALIDITY_MS = 7 * 24 * 60 * 60 * 1_000

export const STRIPE_TEST_ACCEPTED_EVIDENCE_ISSUES = Object.freeze({
  inputInvalid: 'stripe_test_accepted_evidence_input_invalid',
  fieldsInvalid: 'stripe_test_accepted_evidence_fields_invalid',
  discriminatorInvalid: 'stripe_test_accepted_evidence_discriminator_invalid',
  referencesInvalid: 'stripe_test_accepted_evidence_references_invalid',
  revisionInvalid: 'stripe_test_accepted_evidence_revision_invalid',
  verificationInvalid: 'stripe_test_accepted_evidence_verification_invalid',
  moneyInvalid: 'stripe_test_accepted_evidence_money_invalid',
  timeInvalid: 'stripe_test_accepted_evidence_time_invalid',
  digestInvalid: 'stripe_test_accepted_evidence_digest_invalid',
} as const)

type Issue = (typeof STRIPE_TEST_ACCEPTED_EVIDENCE_ISSUES)[keyof typeof STRIPE_TEST_ACCEPTED_EVIDENCE_ISSUES]
type RecordValue = Record<string, unknown>

export type StripeTestAcceptedEvidenceResult = Readonly<{
  valid: boolean
  issues: readonly Issue[]
  evidence: null | Readonly<{
    schema: typeof STRIPE_TEST_ACCEPTED_EVIDENCE_SCHEMA
    stage: 'accepted_test'
    environment: 'test'
    capability: 'saved-card-off-session'
    acceptance_completed: true
    runtime_trusted: false
    completed_reference: null
    evidence_id: '[redacted]'
    preparation_scope_digest: string
    reviewed_application_revision: string
    executed_application_revision: string
    currency: 'usd'
    threshold_micro_usd: number
    starting_balance_micro_usd: number
    top_up_amount_micro_usd: number
    ending_balance_micro_usd: number
    authorization_window_starts_at: string
    authorization_window_ends_at: string
    completed_at: string
    expires_at: string
    subject_digest: string
    references: Readonly<Record<'account' | 'workspace' | 'customer' | 'payment_method' | 'authorization' | 'evidence_destination', '[redacted]'>>
    actors: Readonly<Record<'operator' | 'reviewer' | 'rollback_owner', '[redacted]'>>
    verification: Readonly<{
      environment: true
      account: true
      customer_payment_method_relationship: true
      saved_card_consent: true
      livemode: false
    }>
    results: Readonly<{
      checkout: 'succeeded'
      save_card: 'succeeded'
      off_session_charge: 'succeeded'
      order_attribution: true
      ledger_attribution: true
      idempotent_replay: true
      concurrency: true
      recovery: true
      rollback: 'auto_top_up_disabled'
    }>
  }>
}>

function ordinaryRecord(input: unknown): RecordValue | null {
  if (!input || typeof input !== 'object' || Array.isArray(input) || nodeTypes.isProxy(input)) return null
  try {
    const prototype = Reflect.getPrototypeOf(input)
    if (prototype !== Object.prototype && prototype !== null) return null
    const descriptors = Object.getOwnPropertyDescriptors(input)
    const keys = Reflect.ownKeys(input)
    if (keys.some((key) => typeof key !== 'string')) return null
    const copy: RecordValue = Object.create(null) as RecordValue
    for (const key of keys) {
      if (typeof key !== 'string') return null
      const descriptor = descriptors[key]
      if (!descriptor?.enumerable || !('value' in descriptor)) return null
      copy[key] = descriptor.value
    }
    return copy
  } catch {
    return null
  }
}

function parseUtc(value: unknown): number | null {
  if (typeof value !== 'string' || !UTC_TIMESTAMP.test(value)) return null
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().replace('.000Z', 'Z') === value
    ? timestamp
    : null
}

function safeInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

function rejected(issues: Issue[]): StripeTestAcceptedEvidenceResult {
  return Object.freeze({ valid: false, issues: Object.freeze([...issues]), evidence: null })
}

/**
 * Validates a metadata-only operator-reviewed TEST artifact. Passing this pure
 * structural check never creates a runtime acceptance reference or proves the
 * artifact's issuer; a separately trusted store/signature remains mandatory.
 */
export function validateStripeTestAcceptedEvidence(
  input: unknown,
  options: { now?: string | Date } = {},
): StripeTestAcceptedEvidenceResult {
  const value = ordinaryRecord(input)
  if (!value) return rejected([STRIPE_TEST_ACCEPTED_EVIDENCE_ISSUES.inputInvalid])
  if (Object.keys(value).length !== INPUT_FIELDS.length || INPUT_FIELDS.some((field) => !Object.hasOwn(value, field))) {
    return rejected([STRIPE_TEST_ACCEPTED_EVIDENCE_ISSUES.fieldsInvalid])
  }

  const issues: Issue[] = []
  if (
    value.schema !== STRIPE_TEST_ACCEPTED_EVIDENCE_SCHEMA ||
    value.stage !== 'accepted_test' || value.environment !== 'test' ||
    value.capability !== 'saved-card-off-session' ||
    value.evidence_origin !== 'operator_reviewed_store' || value.synthetic !== false
  ) issues.push(STRIPE_TEST_ACCEPTED_EVIDENCE_ISSUES.discriminatorInvalid)

  const referencesValid =
    typeof value.evidence_id === 'string' && REFERENCE_PATTERNS.evidenceId.test(value.evidence_id) &&
    validDigest(value.preparation_scope_digest) &&
    typeof value.account_ref === 'string' && REFERENCE_PATTERNS.account.test(value.account_ref) &&
    typeof value.workspace_ref === 'string' && REFERENCE_PATTERNS.workspace.test(value.workspace_ref) &&
    typeof value.customer_ref === 'string' && REFERENCE_PATTERNS.customer.test(value.customer_ref) &&
    typeof value.payment_method_ref === 'string' && REFERENCE_PATTERNS.paymentMethod.test(value.payment_method_ref) &&
    typeof value.operator_ref === 'string' && REFERENCE_PATTERNS.operator.test(value.operator_ref) &&
    typeof value.reviewer_ref === 'string' && REFERENCE_PATTERNS.reviewer.test(value.reviewer_ref) &&
    value.operator_ref !== value.reviewer_ref &&
    typeof value.rollback_owner_ref === 'string' && REFERENCE_PATTERNS.rollbackOwner.test(value.rollback_owner_ref) &&
    typeof value.authorization_ref === 'string' && REFERENCE_PATTERNS.authorization.test(value.authorization_ref) &&
    typeof value.evidence_destination_ref === 'string' && REFERENCE_PATTERNS.evidenceDestination.test(value.evidence_destination_ref)
  if (!referencesValid) issues.push(STRIPE_TEST_ACCEPTED_EVIDENCE_ISSUES.referencesInvalid)

  if (
    typeof value.reviewed_application_revision !== 'string' || !REVISION.test(value.reviewed_application_revision) ||
    typeof value.executed_application_revision !== 'string' ||
    value.executed_application_revision !== value.reviewed_application_revision
  ) issues.push(STRIPE_TEST_ACCEPTED_EVIDENCE_ISSUES.revisionInvalid)

  if (
    value.environment_verified !== true || value.account_verified !== true ||
    value.customer_payment_method_relationship_verified !== true ||
    value.saved_card_consent_verified !== true || value.livemode !== false ||
    value.checkout_result !== 'succeeded' || value.save_card_result !== 'succeeded' ||
    value.off_session_charge_result !== 'succeeded' ||
    value.order_attribution_verified !== true || value.ledger_attribution_verified !== true ||
    value.idempotent_replay_verified !== true || value.concurrency_verified !== true ||
    value.recovery_verified !== true || value.rollback_result !== 'auto_top_up_disabled' ||
    value.acceptance_completed !== true
  ) issues.push(STRIPE_TEST_ACCEPTED_EVIDENCE_ISSUES.verificationInvalid)

  const max = STRIPE_TEST_ACCEPTANCE_LIMITS.amountMicroUsd.max
  const threshold = value.threshold_micro_usd
  const starting = value.starting_balance_micro_usd
  const amount = value.top_up_amount_micro_usd
  const ending = value.ending_balance_micro_usd
  if (
    value.currency !== 'usd' ||
    !safeInteger(threshold, STRIPE_TEST_ACCEPTANCE_LIMITS.thresholdMicroUsd.min, STRIPE_TEST_ACCEPTANCE_LIMITS.thresholdMicroUsd.max) ||
    !safeInteger(starting, 0, STRIPE_TEST_ACCEPTANCE_LIMITS.thresholdMicroUsd.max) ||
    !safeInteger(amount, STRIPE_TEST_ACCEPTANCE_LIMITS.amountMicroUsd.min, max) || amount % 10_000 !== 0 ||
    !safeInteger(ending, 0, Number.MAX_SAFE_INTEGER) || starting > threshold ||
    starting + amount !== ending || ending <= threshold
  ) issues.push(STRIPE_TEST_ACCEPTED_EVIDENCE_ISSUES.moneyInvalid)

  const completedAt = parseUtc(value.completed_at)
  const expiresAt = parseUtc(value.expires_at)
  const windowStartsAt = parseUtc(value.authorization_window_starts_at)
  const windowEndsAt = parseUtc(value.authorization_window_ends_at)
  const nowInput = options.now ?? new Date()
  const now = nowInput instanceof Date ? nowInput.getTime() : parseUtc(nowInput)
  if (
    completedAt === null || expiresAt === null || windowStartsAt === null ||
    windowEndsAt === null || now === null || !Number.isFinite(now) ||
    windowStartsAt >= windowEndsAt ||
    windowEndsAt - windowStartsAt > STRIPE_TEST_ACCEPTANCE_LIMITS.maxWindowMilliseconds ||
    completedAt < windowStartsAt || completedAt > windowEndsAt ||
    completedAt > now || expiresAt <= now || expiresAt <= completedAt ||
    expiresAt - completedAt > MAX_VALIDITY_MS
  ) issues.push(STRIPE_TEST_ACCEPTED_EVIDENCE_ISSUES.timeInvalid)

  const expectedSubjectDigest = subjectDigest(value)
  if (!validDigest(value.subject_digest) || value.subject_digest !== expectedSubjectDigest) {
    issues.push(STRIPE_TEST_ACCEPTED_EVIDENCE_ISSUES.digestInvalid)
  }
  if (issues.length > 0) return rejected(issues)

  const evidence = Object.freeze({
    schema: STRIPE_TEST_ACCEPTED_EVIDENCE_SCHEMA,
    stage: 'accepted_test' as const,
    environment: 'test' as const,
    capability: 'saved-card-off-session' as const,
    acceptance_completed: true as const,
    runtime_trusted: false as const,
    completed_reference: null,
    evidence_id: '[redacted]' as const,
    preparation_scope_digest: value.preparation_scope_digest as string,
    reviewed_application_revision: value.reviewed_application_revision as string,
    executed_application_revision: value.executed_application_revision as string,
    currency: 'usd' as const,
    threshold_micro_usd: threshold as number,
    starting_balance_micro_usd: starting as number,
    top_up_amount_micro_usd: amount as number,
    ending_balance_micro_usd: ending as number,
    authorization_window_starts_at: value.authorization_window_starts_at as string,
    authorization_window_ends_at: value.authorization_window_ends_at as string,
    completed_at: value.completed_at as string,
    expires_at: value.expires_at as string,
    subject_digest: value.subject_digest as string,
    references: Object.freeze({ account: '[redacted]' as const, workspace: '[redacted]' as const, customer: '[redacted]' as const, payment_method: '[redacted]' as const, authorization: '[redacted]' as const, evidence_destination: '[redacted]' as const }),
    actors: Object.freeze({ operator: '[redacted]' as const, reviewer: '[redacted]' as const, rollback_owner: '[redacted]' as const }),
    verification: Object.freeze({ environment: true as const, account: true as const, customer_payment_method_relationship: true as const, saved_card_consent: true as const, livemode: false as const }),
    results: Object.freeze({
      checkout: 'succeeded' as const,
      save_card: 'succeeded' as const,
      off_session_charge: 'succeeded' as const,
      order_attribution: true as const,
      ledger_attribution: true as const,
      idempotent_replay: true as const,
      concurrency: true as const,
      recovery: true as const,
      rollback: 'auto_top_up_disabled' as const,
    }),
  })
  return Object.freeze({ valid: true, issues: Object.freeze([] as const), evidence })
}

function validDigest(value: unknown): value is string {
  return typeof value === 'string' && DIGEST.test(value) && !/^sha256:(.)\1{63}$/.test(value)
}

function subjectDigest(value: RecordValue) {
  const canonicalSubject = [
    ['schema', value.schema],
    ['stage', value.stage],
    ['environment', value.environment],
    ['capability', value.capability],
    ['evidence_origin', value.evidence_origin],
    ['synthetic', value.synthetic],
    ['evidence_id', value.evidence_id],
    ['preparation_scope_digest', value.preparation_scope_digest],
    ['account_ref', value.account_ref],
    ['workspace_ref', value.workspace_ref],
    ['customer_ref', value.customer_ref],
    ['payment_method_ref', value.payment_method_ref],
    ['reviewed_application_revision', value.reviewed_application_revision],
    ['executed_application_revision', value.executed_application_revision],
    ['environment_verified', value.environment_verified],
    ['account_verified', value.account_verified],
    ['customer_payment_method_relationship_verified', value.customer_payment_method_relationship_verified],
    ['saved_card_consent_verified', value.saved_card_consent_verified],
    ['livemode', value.livemode],
    ['checkout_result', value.checkout_result],
    ['save_card_result', value.save_card_result],
    ['off_session_charge_result', value.off_session_charge_result],
    ['order_attribution_verified', value.order_attribution_verified],
    ['ledger_attribution_verified', value.ledger_attribution_verified],
    ['idempotent_replay_verified', value.idempotent_replay_verified],
    ['concurrency_verified', value.concurrency_verified],
    ['recovery_verified', value.recovery_verified],
    ['rollback_result', value.rollback_result],
    ['acceptance_completed', value.acceptance_completed],
    ['currency', value.currency],
    ['threshold_micro_usd', value.threshold_micro_usd],
    ['starting_balance_micro_usd', value.starting_balance_micro_usd],
    ['top_up_amount_micro_usd', value.top_up_amount_micro_usd],
    ['ending_balance_micro_usd', value.ending_balance_micro_usd],
    ['authorization_window_starts_at', value.authorization_window_starts_at],
    ['authorization_window_ends_at', value.authorization_window_ends_at],
    ['completed_at', value.completed_at],
    ['expires_at', value.expires_at],
    ['operator_ref', value.operator_ref],
    ['reviewer_ref', value.reviewer_ref],
    ['rollback_owner_ref', value.rollback_owner_ref],
    ['authorization_ref', value.authorization_ref],
    ['evidence_destination_ref', value.evidence_destination_ref],
  ]
  return `sha256:${createHash('sha256')
    .update(`${SUBJECT_DIGEST_DOMAIN}\n${JSON.stringify(canonicalSubject)}`, 'utf8')
    .digest('hex')}`
}
