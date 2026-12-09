import { types as nodeTypes } from 'node:util'

const INPUT_FIELDS = [
  'evidence_id', 'subject_digest', 'reviewed_application_revision',
  'environment', 'capability', 'expected_version', 'expected_nonce', 'purpose',
  'now',
] as const
const EVIDENCE_ID = /^stripe:test:evidence:v1:[a-z2-7]{24,52}$/
const NONCE = /^stripe:test:consume-nonce:v1:[a-z2-7]{24,52}$/
const DIGEST = /^sha256:[a-f0-9]{64}$/
const REVISION = /^[a-f0-9]{40}$/
const UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
const PURPOSE = 'enable_test_saved_card_off_session' as const

type EvidenceRow = Readonly<{
  evidence_id: string
  subject_digest: string
  reviewed_application_revision: string
  environment: string
  capability: string
  version: number
  consume_nonce: string
  consume_purpose: string
  status: string
  expires_at: string
  consumed_at: string | null
}>

type Write = Readonly<Record<string, unknown>>

export type StripeTestEvidenceTransaction = Readonly<{
  lockAndRead(evidenceId: string): Promise<EvidenceRow | null>
  compareAndSwapActiveToConsumed(input: Readonly<{
    evidence_id: string
    expected_version: number
    expected_nonce: string
    consumed_at: string
    purpose: typeof PURPOSE
  }>): Promise<boolean>
  insertReceipt(receipt: Write): Promise<void>
  insertAudit(audit: Write): Promise<void>
}>

export type StripeTestEvidenceRepository = Readonly<{
  transaction<T>(operation: (tx: StripeTestEvidenceTransaction) => Promise<T>): Promise<T>
}>

export type StripeTestEvidenceConsumptionResult =
  | Readonly<{
      ok: true
      receipt: Readonly<{
        status: 'consumed'
        environment: 'test'
        capability: 'saved-card-off-session'
        evidence_id: '[redacted]'
        subject_digest: '[redacted]'
        reviewed_application_revision: string
        purpose: typeof PURPOSE
        consumed_at: string
        atomic_consume_verified: true
        completed_reference: null
      }>
    }>
  | Readonly<{
      ok: false
      code: 'stripe_test_evidence_not_consumable'
      receipt: null
    }>

type RecordValue = Record<string, unknown>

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

function parseUtc(value: unknown) {
  if (typeof value !== 'string' || !UTC_TIMESTAMP.test(value)) return null
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().replace('.000Z', 'Z') === value
    ? timestamp
    : null
}

function denied(): StripeTestEvidenceConsumptionResult {
  return Object.freeze({
    ok: false,
    code: 'stripe_test_evidence_not_consumable',
    receipt: null,
  })
}

/**
 * Runs the final active-to-consumed compare-and-swap through a caller-owned
 * transaction. It writes only redacted receipts and never issues a runtime
 * acceptance reference. The repository is responsible for real row locking.
 */
export async function consumeStripeTestEvidence(
  input: unknown,
  dependencies: { repository: StripeTestEvidenceRepository },
): Promise<StripeTestEvidenceConsumptionResult> {
  const request = ordinaryRecord(input)
  if (
    !request || Object.keys(request).length !== INPUT_FIELDS.length ||
    INPUT_FIELDS.some((field) => !Object.hasOwn(request, field)) ||
    typeof request.evidence_id !== 'string' || !EVIDENCE_ID.test(request.evidence_id) ||
    typeof request.subject_digest !== 'string' || !DIGEST.test(request.subject_digest) ||
    /^sha256:(.)\1{63}$/.test(request.subject_digest) ||
    typeof request.reviewed_application_revision !== 'string' || !REVISION.test(request.reviewed_application_revision) ||
    request.environment !== 'test' || request.capability !== 'saved-card-off-session' ||
    typeof request.expected_version !== 'number' || !Number.isSafeInteger(request.expected_version) || request.expected_version < 1 ||
    typeof request.expected_nonce !== 'string' || !NONCE.test(request.expected_nonce) ||
    request.purpose !== PURPOSE || parseUtc(request.now) === null
  ) return denied()

  return dependencies.repository.transaction(async (tx) => {
    const current = await tx.lockAndRead(request.evidence_id as string)
    const nowMs = parseUtc(request.now)
    const expiresAt = parseUtc(current?.expires_at)
    if (
      !current || nowMs === null || expiresAt === null || expiresAt <= nowMs ||
      current.evidence_id !== request.evidence_id ||
      current.subject_digest !== request.subject_digest ||
      current.reviewed_application_revision !== request.reviewed_application_revision ||
      current.environment !== 'test' || current.capability !== 'saved-card-off-session' ||
      current.version !== request.expected_version ||
      current.consume_nonce !== request.expected_nonce ||
      current.consume_purpose !== PURPOSE || current.status !== 'active' ||
      current.consumed_at !== null
    ) return denied()

    const consumed = await tx.compareAndSwapActiveToConsumed({
      evidence_id: request.evidence_id as string,
      expected_version: request.expected_version as number,
      expected_nonce: request.expected_nonce as string,
      consumed_at: request.now as string,
      purpose: PURPOSE,
    })
    if (!consumed) return denied()

    const receipt = Object.freeze({
      status: 'consumed' as const,
      environment: 'test' as const,
      capability: 'saved-card-off-session' as const,
      evidence_id: '[redacted]' as const,
      subject_digest: '[redacted]' as const,
      reviewed_application_revision: request.reviewed_application_revision as string,
      purpose: PURPOSE,
      consumed_at: request.now as string,
      atomic_consume_verified: true as const,
      completed_reference: null,
    })
    await tx.insertReceipt(receipt)
    await tx.insertAudit(Object.freeze({
      action: 'stripe_test_evidence.consume',
      environment: 'test',
      capability: 'saved-card-off-session',
      evidence_id: '[redacted]',
      subject_digest: '[redacted]',
      purpose: PURPOSE,
      consumed_at: request.now,
      completed_reference: null,
    }))
    return Object.freeze({ ok: true as const, receipt })
  })
}
