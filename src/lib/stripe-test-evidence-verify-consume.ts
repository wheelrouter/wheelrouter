import { types as nodeTypes } from 'node:util'

import {
  consumeStripeTestEvidence,
  type StripeTestEvidenceConsumptionResult,
  type StripeTestEvidenceRepository,
} from './stripe-test-evidence-consumption'
import { verifyStripeTestTrustedEvidence } from './stripe-test-trusted-evidence'

type RecordValue = Record<string, unknown>

type CompositionDependencies = Readonly<{
  accepted_artifact: unknown
  now: string | Date
  expected_environment: 'test'
  expected_capability: 'saved-card-off-session'
  expected_revision: string
  public_key_registry: Readonly<Record<string, unknown>>
  status_snapshot: unknown
  expected_version: number
  expected_nonce: string
  purpose: string
  repository: StripeTestEvidenceRepository
}> & Readonly<Record<string, unknown>>

export type StripeTestEvidenceCompositionResult =
  | StripeTestEvidenceConsumptionResult
  | Readonly<{
      ok: false
      code: 'stripe_test_evidence_verification_failed'
      receipt: null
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

function verificationFailed(): StripeTestEvidenceCompositionResult {
  return Object.freeze({
    ok: false,
    code: 'stripe_test_evidence_verification_failed',
    receipt: null,
  })
}

/**
 * Composes cryptographic/artifact preflight with the caller-owned atomic
 * repository transition. Raw identity bindings are copied from the verified
 * envelope and status snapshot, never from caller-supplied consume overrides.
 */
export async function composeStripeTestEvidenceVerificationAndConsumption(
  envelopeInput: unknown,
  dependencies: CompositionDependencies,
): Promise<StripeTestEvidenceCompositionResult> {
  const envelope = ordinaryRecord(envelopeInput)
  const status = ordinaryRecord(dependencies.status_snapshot)
  if (!envelope || !status) return verificationFailed()

  const verification = verifyStripeTestTrustedEvidence(envelope, {
    accepted_artifact: dependencies.accepted_artifact,
    now: dependencies.now,
    expected_environment: dependencies.expected_environment,
    expected_capability: dependencies.expected_capability,
    expected_revision: dependencies.expected_revision,
    public_key_registry: dependencies.public_key_registry,
    status_snapshot: status,
  })
  if (
    !verification.valid || !verification.verification ||
    verification.verification.trusted !== true ||
    verification.verification.atomic_consume_required !== true ||
    verification.verification.completed_reference !== null
  ) return verificationFailed()

  if (
    status.version !== dependencies.expected_version ||
    status.consume_nonce !== dependencies.expected_nonce ||
    dependencies.purpose !== 'enable_test_saved_card_off_session'
  ) {
    return Object.freeze({
      ok: false,
      code: 'stripe_test_evidence_not_consumable' as const,
      receipt: null,
    })
  }

  return consumeStripeTestEvidence({
    evidence_id: envelope.evidence_id,
    subject_digest: envelope.subject_digest,
    reviewed_application_revision: envelope.reviewed_application_revision,
    environment: 'test',
    capability: 'saved-card-off-session',
    expected_version: status.version,
    expected_nonce: status.consume_nonce,
    purpose: 'enable_test_saved_card_off_session',
    now: dependencies.now instanceof Date
      ? dependencies.now.toISOString().replace('.000Z', 'Z')
      : dependencies.now,
  }, { repository: dependencies.repository })
}
