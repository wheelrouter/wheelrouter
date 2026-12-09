import { createPublicKey, verify as verifySignature } from 'node:crypto'
import { types as nodeTypes } from 'node:util'

import { validateStripeTestAcceptedEvidence } from './stripe-test-accepted-evidence'

export const STRIPE_TEST_TRUSTED_EVIDENCE_SCHEMA =
  'ai_gateway.stripe_test_trusted_evidence.v1' as const

const SIGNATURE_DOMAIN = 'ai-gateway/stripe-test-trusted-evidence/signature/v1'
const FIELDS = [
  'schema', 'algorithm', 'issuer_ref', 'key_id', 'environment', 'capability',
  'evidence_id', 'subject_digest', 'reviewed_application_revision', 'issued_at',
  'expires_at', 'signature',
] as const
const ISSUER_REF = /^stripe:test:issuer:v1:[a-z2-7]{24,52}$/
const KEY_ID = /^stripe:test:trust-key:v1:[a-z2-7]{24,52}$/
const EVIDENCE_ID = /^stripe:test:evidence:v1:[a-z2-7]{24,52}$/
const DIGEST = /^sha256:[a-f0-9]{64}$/
const REVISION = /^[a-f0-9]{40}$/
const UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
const BASE64URL = /^[A-Za-z0-9_-]+$/
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')
const KEY_RECORD_FIELDS = [
  'algorithm', 'issuer_ref', 'environment', 'capability', 'status',
  'public_key_spki_base64url',
] as const
const MAX_VALIDITY_MS = 7 * 24 * 60 * 60 * 1_000

type RecordValue = Record<string, unknown>
type Issue =
  | 'stripe_test_trusted_evidence_input_invalid'
  | 'stripe_test_trusted_evidence_fields_invalid'
  | 'stripe_test_trusted_evidence_envelope_invalid'
  | 'stripe_test_trusted_evidence_expectation_mismatch'
  | 'stripe_test_trusted_evidence_time_invalid'
  | 'stripe_test_trusted_evidence_key_invalid'
  | 'stripe_test_trusted_evidence_status_invalid'
  | 'stripe_test_trusted_evidence_signature_invalid'

export type StripeTestTrustedEvidenceVerification = Readonly<{
  valid: boolean
  issues: readonly Issue[]
  verification: null | Readonly<{
    trusted: true
    environment: 'test'
    capability: 'saved-card-off-session'
    evidence_id: '[redacted]'
    subject_digest: string
    reviewed_application_revision: string
    issuer_ref: '[redacted]'
    key_id: '[redacted]'
    issued_at: string
    expires_at: string
    signature_verified: true
    status_verified: true
    atomic_consume_required: true
    completed_reference: null
  }>
}>

type VerificationOptions = Readonly<{
  now: string | Date
  expected_environment: 'test'
  expected_capability: 'saved-card-off-session'
  expected_revision: string
  public_key_registry: Readonly<Record<string, unknown>>
  status_snapshot: unknown
  accepted_artifact: unknown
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

function parseUtc(value: unknown) {
  if (typeof value !== 'string' || !UTC_TIMESTAMP.test(value)) return null
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().replace('.000Z', 'Z') === value
    ? timestamp
    : null
}

function rejected(issue: Issue): StripeTestTrustedEvidenceVerification {
  return Object.freeze({ valid: false, issues: Object.freeze([issue]), verification: null })
}

function signatureBytes(value: unknown) {
  if (typeof value !== 'string' || !BASE64URL.test(value) || value.includes('=')) return null
  try {
    const bytes = Buffer.from(value, 'base64url')
    return bytes.length === 64 && bytes.toString('base64url') === value ? bytes : null
  } catch {
    return null
  }
}

function readEd25519PublicKey(value: unknown) {
  if (typeof value !== 'string' || value.length !== 59 || !BASE64URL.test(value)) return null
  try {
    const der = Buffer.from(value, 'base64url')
    if (
      der.length !== 44 || der.toString('base64url') !== value ||
      !der.subarray(0, ED25519_SPKI_PREFIX.length).equals(ED25519_SPKI_PREFIX)
    ) return null
    const key = createPublicKey({ key: der, format: 'der', type: 'spki' })
    const exported = key.export({ format: 'der', type: 'spki' })
    return key.type === 'public' && key.asymmetricKeyType === 'ed25519' &&
      Buffer.isBuffer(exported) && exported.equals(der)
      ? key
      : null
  } catch {
    return null
  }
}

function signaturePayload(envelope: RecordValue) {
  const subject = [
    ['schema', envelope.schema],
    ['algorithm', envelope.algorithm],
    ['issuer_ref', envelope.issuer_ref],
    ['key_id', envelope.key_id],
    ['environment', envelope.environment],
    ['capability', envelope.capability],
    ['evidence_id', envelope.evidence_id],
    ['subject_digest', envelope.subject_digest],
    ['reviewed_application_revision', envelope.reviewed_application_revision],
    ['issued_at', envelope.issued_at],
    ['expires_at', envelope.expires_at],
  ]
  return Buffer.from(`${SIGNATURE_DOMAIN}\n${JSON.stringify(subject)}`, 'utf8')
}

/**
 * Verifies a signed evidence envelope against caller-supplied, read-only trust
 * snapshots. It cannot issue a runtime reference or atomically consume the
 * evidence; the trusted store must perform that state transition separately.
 */
export function verifyStripeTestTrustedEvidence(
  input: unknown,
  options: VerificationOptions,
): StripeTestTrustedEvidenceVerification {
  const envelope = ordinaryRecord(input)
  if (!envelope) return rejected('stripe_test_trusted_evidence_input_invalid')
  if (Object.keys(envelope).length !== FIELDS.length || FIELDS.some((field) => !Object.hasOwn(envelope, field))) {
    return rejected('stripe_test_trusted_evidence_fields_invalid')
  }
  if (
    envelope.schema !== STRIPE_TEST_TRUSTED_EVIDENCE_SCHEMA ||
    envelope.algorithm !== 'Ed25519' || envelope.environment !== 'test' ||
    envelope.capability !== 'saved-card-off-session' ||
    typeof envelope.issuer_ref !== 'string' || !ISSUER_REF.test(envelope.issuer_ref) ||
    typeof envelope.key_id !== 'string' || !KEY_ID.test(envelope.key_id) ||
    typeof envelope.evidence_id !== 'string' || !EVIDENCE_ID.test(envelope.evidence_id) ||
    typeof envelope.subject_digest !== 'string' || !DIGEST.test(envelope.subject_digest) ||
    /^sha256:(.)\1{63}$/.test(envelope.subject_digest) ||
    typeof envelope.reviewed_application_revision !== 'string' ||
    !REVISION.test(envelope.reviewed_application_revision)
  ) return rejected('stripe_test_trusted_evidence_envelope_invalid')

  const acceptedArtifact = validateStripeTestAcceptedEvidence(
    options.accepted_artifact,
    { now: options.now },
  )
  const acceptedIdentity = ordinaryRecord(options.accepted_artifact)
  if (
    !acceptedArtifact.valid || !acceptedArtifact.evidence ||
    acceptedArtifact.evidence.runtime_trusted !== false ||
    acceptedArtifact.evidence.completed_reference !== null ||
    !acceptedIdentity || acceptedIdentity.evidence_id !== envelope.evidence_id ||
    acceptedIdentity.subject_digest !== envelope.subject_digest ||
    acceptedIdentity.reviewed_application_revision !== envelope.reviewed_application_revision ||
    acceptedIdentity.environment !== envelope.environment ||
    acceptedIdentity.capability !== envelope.capability
  ) return rejected('stripe_test_trusted_evidence_expectation_mismatch')

  if (
    options.expected_environment !== envelope.environment ||
    options.expected_capability !== envelope.capability ||
    options.expected_revision !== envelope.reviewed_application_revision ||
    !REVISION.test(options.expected_revision)
  ) return rejected('stripe_test_trusted_evidence_expectation_mismatch')

  const issuedAt = parseUtc(envelope.issued_at)
  const expiresAt = parseUtc(envelope.expires_at)
  const now = options.now instanceof Date ? options.now.getTime() : parseUtc(options.now)
  if (
    issuedAt === null || expiresAt === null || now === null || !Number.isFinite(now) ||
    issuedAt > now || expiresAt <= now || expiresAt <= issuedAt ||
    expiresAt - issuedAt > MAX_VALIDITY_MS
  ) return rejected('stripe_test_trusted_evidence_time_invalid')

  let keyRecord: RecordValue | null
  try {
    keyRecord = ordinaryRecord(options.public_key_registry[envelope.key_id])
  } catch {
    keyRecord = null
  }
  const publicKey = readEd25519PublicKey(keyRecord?.public_key_spki_base64url)
  if (
    !keyRecord || Object.keys(keyRecord).length !== KEY_RECORD_FIELDS.length ||
    KEY_RECORD_FIELDS.some((field) => !Object.hasOwn(keyRecord as RecordValue, field)) ||
    keyRecord.algorithm !== 'Ed25519' ||
    keyRecord.issuer_ref !== envelope.issuer_ref || keyRecord.environment !== 'test' ||
    keyRecord.capability !== 'saved-card-off-session' || keyRecord.status !== 'active' ||
    !publicKey
  ) return rejected('stripe_test_trusted_evidence_key_invalid')

  const status = ordinaryRecord(options.status_snapshot)
  if (
    !status || status.evidence_id !== envelope.evidence_id ||
    status.subject_digest !== envelope.subject_digest ||
    status.reviewed_application_revision !== envelope.reviewed_application_revision ||
    status.status !== 'active' || status.consumed !== false
  ) return rejected('stripe_test_trusted_evidence_status_invalid')

  const signature = signatureBytes(envelope.signature)
  if (!signature) return rejected('stripe_test_trusted_evidence_signature_invalid')
  try {
    if (!verifySignature(null, signaturePayload(envelope), publicKey, signature)) {
      return rejected('stripe_test_trusted_evidence_signature_invalid')
    }
  } catch {
    return rejected('stripe_test_trusted_evidence_signature_invalid')
  }

  const verification = Object.freeze({
    trusted: true as const,
    environment: 'test' as const,
    capability: 'saved-card-off-session' as const,
    evidence_id: '[redacted]' as const,
    subject_digest: envelope.subject_digest,
    reviewed_application_revision: envelope.reviewed_application_revision,
    issuer_ref: '[redacted]' as const,
    key_id: '[redacted]' as const,
    issued_at: envelope.issued_at as string,
    expires_at: envelope.expires_at as string,
    signature_verified: true as const,
    status_verified: true as const,
    atomic_consume_required: true as const,
    completed_reference: null,
  })
  return Object.freeze({ valid: true, issues: Object.freeze([] as const), verification })
}
