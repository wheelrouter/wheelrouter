import { createHash } from 'node:crypto'

import {
  MANAGED_ACCEPTANCE_REQUIRED_ASSERTIONS,
  parseManagedAcceptanceArtifact,
} from './managed-acceptance-artifact'
import type { ManagedCoreConfig } from './sub2api-managed-client.server'

type Environment = Readonly<Record<string, string | undefined>>

const SHA256 = /^[a-f0-9]{64}$/
const EVIDENCE_REF = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{7,199}$/
const PLACEHOLDER = /(replace-with|change-?me|placeholder|example|todo|pending)/i
const EMPTY_SHA256 = createHash('sha256').update('').digest('hex')
const MAX_MANIFEST_BYTES = 64 * 1024
const MAX_VALIDITY_MS = 7 * 24 * 60 * 60 * 1_000
const MAX_EVIDENCE_AGE_MS = 30 * 24 * 60 * 60 * 1_000

export type ManagedAcceptanceType = 'sandbox' | 'authenticated' | 'image'

export type ManagedAcceptanceEvidence = {
  contentSha256: string
  completedAt: Date
  reference: string
  subjectSha256: string
  type: ManagedAcceptanceType
}

export type ManagedAcceptanceEvidenceManifest = {
  evidence: ReadonlyMap<ManagedAcceptanceType, ManagedAcceptanceEvidence>
  expiresAt: Date
  observedAt: Date
}

/**
 * Reads a checksum-pinned operator manifest for completed managed acceptance.
 * A reference string is never enough: every entry is time-bound, declares the
 * immutable acceptance artifact hash, and is bound to the current safe release
 * subject. The artifact itself remains outside deployment configuration.
 */
export function readManagedAcceptanceEvidenceManifest(
  config: ManagedCoreConfig,
  environment: Environment = process.env,
  now = new Date(),
): ManagedAcceptanceEvidenceManifest {
  const raw = environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON ?? ''
  if (!raw || Buffer.byteLength(raw, 'utf8') > MAX_MANIFEST_BYTES) {
    throw new Error('managed_acceptance_evidence_missing')
  }
  const expectedDigest =
    environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_SHA256?.trim().toLowerCase() ?? ''
  const actualDigest = sha256(raw)
  if (!validDigest(expectedDigest) || expectedDigest !== actualDigest) {
    throw new Error('managed_acceptance_evidence_digest_invalid')
  }

  let value: unknown
  try { value = JSON.parse(raw) }
  catch { throw new Error('managed_acceptance_evidence_invalid') }
  const record = strictRecord(value, [
    'environment',
    'evidence',
    'expires_at',
    'instance_id',
    'observed_at',
    'schema',
  ])
  if (record.schema !== 'wheelrouter.managed-acceptance-evidence.v1' ||
      record.instance_id !== config.instanceId ||
      record.environment !== config.environment ||
      !Array.isArray(record.evidence) || record.evidence.length !== 3) {
    throw new Error('managed_acceptance_evidence_mismatch')
  }

  const observedAt = parseDate(record.observed_at)
  const expiresAt = parseDate(record.expires_at)
  const nowMs = now.getTime()
  if (!Number.isFinite(nowMs) || observedAt.getTime() > nowMs + 60_000 ||
      expiresAt.getTime() <= nowMs || expiresAt.getTime() <= observedAt.getTime() ||
      expiresAt.getTime() - observedAt.getTime() > MAX_VALIDITY_MS) {
    throw new Error('managed_acceptance_evidence_expired')
  }

  const evidence = new Map<ManagedAcceptanceType, ManagedAcceptanceEvidence>()
  for (const item of record.evidence) {
    const parsed = parseEvidence(item, config, environment, observedAt, now)
    if (evidence.has(parsed.type)) throw new Error('managed_acceptance_evidence_invalid')
    evidence.set(parsed.type, parsed)
  }
  if (!evidence.has('sandbox') || !evidence.has('authenticated') || !evidence.has('image')) {
    throw new Error('managed_acceptance_evidence_invalid')
  }
  return { evidence, observedAt, expiresAt }
}

export function managedAcceptanceSubjectSha256(
  type: ManagedAcceptanceType,
  config: ManagedCoreConfig,
  environment: Environment = process.env,
) {
  if (type === 'image') {
    const raw = environment.SUB2API_MANAGED_IMAGE_MODELS_JSON?.trim() ?? ''
    if (!raw) throw new Error('managed_acceptance_evidence_subject_invalid')
    return sha256(raw)
  }
  return sha256(JSON.stringify({
    schema: type === 'authenticated'
      ? 'wheelrouter.managed-authenticated-subject.v1'
      : 'wheelrouter.managed-sandbox-subject.v1',
    instance_id: config.instanceId,
    environment: config.environment,
    origin: config.origin,
    group_id: config.groupId,
  }))
}

function parseEvidence(
  value: unknown,
  config: ManagedCoreConfig,
  environment: Environment,
  observedAt: Date,
  now: Date,
): ManagedAcceptanceEvidence {
  const row = strictRecord(value, [
    'completed_at',
    'content_sha256',
    'reference',
    'status',
    'subject_sha256',
    'type',
  ])
  const type = row.type
  if (type !== 'sandbox' && type !== 'authenticated' && type !== 'image') {
    throw new Error('managed_acceptance_evidence_invalid')
  }
  const expectedReference = type === 'sandbox'
    ? environment.MANAGED_SANDBOX_ACCEPTANCE_REF
    : type === 'authenticated'
      ? environment.MANAGED_AUTHENTICATED_ACCEPTANCE_REF
      : environment.MANAGED_IMAGE_ACCEPTANCE_REF
  const reference = typeof row.reference === 'string' ? row.reference.trim() : ''
  const contentSha256 = typeof row.content_sha256 === 'string'
    ? row.content_sha256.trim().toLowerCase()
    : ''
  const subjectSha256 = typeof row.subject_sha256 === 'string'
    ? row.subject_sha256.trim().toLowerCase()
    : ''
  const completedAt = parseDate(row.completed_at)
  if (row.status !== 'passed' || !validReference(reference) ||
      reference !== expectedReference?.trim() || !validDigest(contentSha256) ||
      completedAt.getTime() > observedAt.getTime() ||
      completedAt.getTime() > now.getTime() + 60_000 ||
      now.getTime() - completedAt.getTime() > MAX_EVIDENCE_AGE_MS ||
      subjectSha256 !== managedAcceptanceSubjectSha256(type, config, environment)) {
    throw new Error('managed_acceptance_evidence_mismatch')
  }
  verifyAcceptanceArtifactContent({
    completedAt,
    contentSha256,
    environment,
    now,
    reference,
    type,
  })
  return { contentSha256, completedAt, reference, subjectSha256, type }
}

function verifyAcceptanceArtifactContent(input: {
  completedAt: Date
  contentSha256: string
  environment: Environment
  now: Date
  reference: string
  type: ManagedAcceptanceType
}) {
  const raw = readAcceptanceArtifactRaw(input.type, input.environment)
  if (!raw) {
    throw new Error('managed_acceptance_evidence_content_unverified')
  }

  let artifact
  try {
    artifact = parseManagedAcceptanceArtifact(raw, input.now)
  } catch {
    throw new Error('managed_acceptance_evidence_content_mismatch')
  }
  const derivedImage = input.type === 'image' && artifact.type === 'sandbox'
  if (
    (artifact.type !== input.type && !derivedImage) ||
    artifact.contentSha256 !== input.contentSha256 ||
    artifact.completedAt.getTime() !== input.completedAt.getTime()
  ) {
    throw new Error('managed_acceptance_evidence_content_mismatch')
  }
  if (derivedImage) {
    const sandboxReference = input.environment.MANAGED_SANDBOX_ACCEPTANCE_REF?.trim()
    const required = MANAGED_ACCEPTANCE_REQUIRED_ASSERTIONS.image
    const names = new Set(artifact.assertions.map((assertion) => assertion.name))
    if (
      sandboxReference !== input.reference ||
      required.some((name) => !names.has(name))
    ) {
      throw new Error('managed_acceptance_evidence_content_mismatch')
    }
  }
}

function readAcceptanceArtifactRaw(
  type: ManagedAcceptanceType,
  environment: Environment,
) {
  if (type === 'sandbox') {
    return environment.MANAGED_SANDBOX_ACCEPTANCE_ARTIFACT_JSON ?? ''
  }
  if (type === 'authenticated') {
    return environment.MANAGED_AUTHENTICATED_ACCEPTANCE_ARTIFACT_JSON ?? ''
  }
  return environment.MANAGED_IMAGE_ACCEPTANCE_ARTIFACT_JSON ??
    environment.MANAGED_SANDBOX_ACCEPTANCE_ARTIFACT_JSON ?? ''
}

function validReference(value: string) {
  return EVIDENCE_REF.test(value) && !PLACEHOLDER.test(value) && !/[\r\n]/.test(value)
}

function validDigest(value: string) {
  return SHA256.test(value) && value !== EMPTY_SHA256 && !/^(.)\1{63}$/.test(value)
}

function sha256(value: string) {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('managed_acceptance_evidence_invalid')
  }
  return value as Record<string, unknown>
}

function strictRecord(value: unknown, allowedKeys: readonly string[]) {
  const record = asRecord(value)
  const allowed = new Set(allowedKeys)
  if (Object.keys(record).some((key) => !allowed.has(key))) {
    throw new Error('managed_acceptance_evidence_invalid')
  }
  return record
}

function parseDate(value: unknown) {
  if (typeof value !== 'string') throw new Error('managed_acceptance_evidence_invalid')
  const date = new Date(value)
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) {
    throw new Error('managed_acceptance_evidence_invalid')
  }
  return date
}
