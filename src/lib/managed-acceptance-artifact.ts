import { createHash } from 'node:crypto'

const MAX_ARTIFACT_BYTES = 256 * 1024
const MAX_CLOCK_SKEW_MS = 60_000
const SAFE_NAME = /^[a-z][a-z0-9_]{2,99}$/
const SHA256 = /^[a-f0-9]{64}$/
const SECRET_FIELD = /(authorization|bearer|cookie|credential|password|plaintext|private.?key|secret|session.?token)/i

export const MANAGED_ACCEPTANCE_OBJECTS = {
  authenticated: 'managed_authenticated_http_acceptance',
  image: 'managed_image_acceptance',
  sandbox: 'managed_sandbox_acceptance',
} as const

export type ManagedAcceptanceArtifactType = keyof typeof MANAGED_ACCEPTANCE_OBJECTS

export const MANAGED_ACCEPTANCE_REQUIRED_ASSERTIONS: Readonly<
  Record<ManagedAcceptanceArtifactType, readonly string[]>
> = {
  authenticated: [
    'better_auth_session_is_valid',
    'session_user_belongs_to_isolated_database',
    'session_catalog_is_account_scoped_and_managed',
    'native_identity_is_created_or_reused_once',
    'native_test_balance_is_pre_funded',
    'session_created_frontend_api_key_over_http',
    'api_key_reads_models_over_http',
    'api_key_completes_synthetic_text_over_http',
    'api_key_completes_synthetic_image_over_http',
    'disabled_frontend_key_is_rejected_over_http',
  ],
  image: [
    'image_request_uses_account_scoped_native_key',
    'image_receipt_reconciles_exact_cost',
    'image_idempotency_replay_is_rejected',
    'image_replay_creates_no_second_debit',
  ],
  sandbox: [
    'managed_identity_is_created_or_reused_once',
    'native_test_credit_is_replay_safe',
    'synthetic_text_receipt_reconciles_exact_cost',
    'disabled_frontend_key_is_rejected',
  ],
}

type ManagedAcceptanceAssertion = {
  name: string
  passed: true
}

export type ManagedAcceptanceArtifact = {
  assertions: readonly ManagedAcceptanceAssertion[]
  completedAt: Date
  contentSha256: string
  hashInput: string
  object: (typeof MANAGED_ACCEPTANCE_OBJECTS)[ManagedAcceptanceArtifactType]
  type: ManagedAcceptanceArtifactType
}

export type ManagedAcceptanceArtifactMetadata = {
  assertionCount: number
  completedAt: string
  contentSha256: string
  object: ManagedAcceptanceArtifact['object']
  status: 'passed'
  type: ManagedAcceptanceArtifactType
}

/**
 * Turns one completed, synthetic managed acceptance report into the only bytes
 * operators may hash into release evidence. The importer is intentionally
 * pure: it does not read files or environment state and cannot run acceptance.
 */
export function parseManagedAcceptanceArtifact(
  raw: string,
  now = new Date(),
): ManagedAcceptanceArtifact {
  if (!raw || Buffer.byteLength(raw, 'utf8') > MAX_ARTIFACT_BYTES) {
    throw new Error('managed_acceptance_artifact_invalid')
  }

  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new Error('managed_acceptance_artifact_invalid')
  }

  rejectSecretFields(value)
  const record = strictRecord(value, [
    'assertions',
    'completed_at',
    'environment',
    'isolation',
    'object',
    'safety',
    'status',
  ])
  const type = acceptanceType(record.object)
  if (
    record.status !== 'passed' ||
    record.environment !== 'test' ||
    record.isolation !== 'isolated'
  ) {
    throw new Error('managed_acceptance_artifact_not_safe')
  }

  const safety = strictRecord(record.safety, [
    'provider_egress',
    'real_payment',
    'secrets_logged',
  ])
  if (
    safety.provider_egress !== false ||
    safety.real_payment !== false ||
    safety.secrets_logged !== false
  ) {
    throw new Error('managed_acceptance_artifact_not_safe')
  }

  const completedAt = parseCompletedAt(record.completed_at, now)
  const assertions = parseAssertions(record.assertions, type)
  const normalized = {
    assertions: [...assertions].sort((left, right) => left.name.localeCompare(right.name)),
    completed_at: completedAt.toISOString(),
    environment: 'test' as const,
    isolation: 'isolated' as const,
    object: MANAGED_ACCEPTANCE_OBJECTS[type],
    safety: {
      provider_egress: false,
      real_payment: false,
      secrets_logged: false,
    },
    status: 'passed' as const,
  }
  const hashInput = JSON.stringify(normalized)
  const contentSha256 = sha256(hashInput)
  if (!SHA256.test(contentSha256)) {
    throw new Error('managed_acceptance_artifact_invalid')
  }

  return {
    assertions: normalized.assertions,
    completedAt,
    contentSha256,
    hashInput,
    object: normalized.object,
    type,
  }
}

export function safeManagedAcceptanceArtifactMetadata(
  artifact: ManagedAcceptanceArtifact,
): ManagedAcceptanceArtifactMetadata {
  return {
    assertionCount: artifact.assertions.length,
    completedAt: artifact.completedAt.toISOString(),
    contentSha256: artifact.contentSha256,
    object: artifact.object,
    status: 'passed',
    type: artifact.type,
  }
}

function acceptanceType(value: unknown): ManagedAcceptanceArtifactType {
  for (const [type, object] of Object.entries(MANAGED_ACCEPTANCE_OBJECTS)) {
    if (value === object) return type as ManagedAcceptanceArtifactType
  }
  throw new Error('managed_acceptance_artifact_unknown')
}

function parseAssertions(
  value: unknown,
  type: ManagedAcceptanceArtifactType,
): readonly ManagedAcceptanceAssertion[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 100) {
    throw new Error('managed_acceptance_artifact_assertions_invalid')
  }
  const names = new Set<string>()
  const assertions = value.map((item) => {
    const assertion = strictRecord(item, ['name', 'passed'])
    if (
      typeof assertion.name !== 'string' ||
      !SAFE_NAME.test(assertion.name) ||
      assertion.passed !== true ||
      names.has(assertion.name)
    ) {
      throw new Error('managed_acceptance_artifact_assertions_invalid')
    }
    names.add(assertion.name)
    return { name: assertion.name, passed: true as const }
  })

  if (MANAGED_ACCEPTANCE_REQUIRED_ASSERTIONS[type].some((name) => !names.has(name))) {
    throw new Error('managed_acceptance_artifact_assertions_missing')
  }
  return assertions
}

function parseCompletedAt(value: unknown, now: Date) {
  if (typeof value !== 'string') {
    throw new Error('managed_acceptance_artifact_time_invalid')
  }
  const date = new Date(value)
  const nowMs = now.getTime()
  if (
    !Number.isFinite(nowMs) ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString() !== value ||
    date.getTime() > nowMs + MAX_CLOCK_SKEW_MS
  ) {
    throw new Error('managed_acceptance_artifact_time_invalid')
  }
  return date
}

function strictRecord(value: unknown, allowedKeys: readonly string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('managed_acceptance_artifact_invalid')
  }
  const record = value as Record<string, unknown>
  const allowed = new Set(allowedKeys)
  if (Object.keys(record).some((key) => !allowed.has(key))) {
    throw new Error('managed_acceptance_artifact_unknown_field')
  }
  return record
}

function rejectSecretFields(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) rejectSecretFields(item)
    return
  }
  if (!value || typeof value !== 'object') return
  for (const [key, item] of Object.entries(value)) {
    if (key !== 'secrets_logged' && SECRET_FIELD.test(key)) {
      throw new Error('managed_acceptance_artifact_secret_field')
    }
    rejectSecretFields(item)
  }
}

function sha256(value: string) {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}
