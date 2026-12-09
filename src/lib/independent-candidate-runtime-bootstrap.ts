import { createHash } from 'node:crypto'

import {
  INDEPENDENT_CANDIDATE_ID,
  INDEPENDENT_CANDIDATE_TRACK,
  validateIndependentCandidateIsolation,
  type IndependentCandidateIsolationEnvironment,
  type KnownIsolationResources,
} from './independent-candidate-isolation'

const MAX_CLOCK_SKEW_MS = 60_000
const MAX_OBSERVATION_AGE_MS = 5 * 60_000
const MAX_ARTIFACT_BYTES = 64 * 1024
const RELEASE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/
const REVISION = /^[a-f0-9]{40}$/

export const INDEPENDENT_CANDIDATE_BOOTSTRAP_OBJECT =
  'wheelrouter.independent-candidate-bootstrap.v1' as const

export const INDEPENDENT_CANDIDATE_BOOTSTRAP_CHECKS = [
  'isolation',
  'database',
  'redis',
  'storage',
  'migrations',
] as const

type BootstrapCheck = (typeof INDEPENDENT_CANDIDATE_BOOTSTRAP_CHECKS)[number]

export type IndependentCandidateRuntimeBootstrapArtifact = {
  hashInput: string
  contentSha256: string
  observedAt: Date
  release: string
  revision: string
}

export type IndependentCandidateRuntimeBootstrapResult =
  | {
      ready: true
      productReady: false
      blockers: []
      artifact: IndependentCandidateRuntimeBootstrapArtifact
    }
  | {
      ready: false
      productReady: false
      blockers: string[]
      artifact: null
    }

/**
 * Validates a read-only observation emitted by the future Go candidate. This
 * does not probe services or grant product readiness: the bootstrap is allowed
 * to report ready only while every customer-data and external-side-effect
 * writer remains disabled.
 */
export function evaluateIndependentCandidateRuntimeBootstrap(input: {
  rawArtifact: string
  environment?: IndependentCandidateIsolationEnvironment
  knownResources?: KnownIsolationResources
  now?: Date
}): IndependentCandidateRuntimeBootstrapResult {
  const isolation = validateIndependentCandidateIsolation(
    input.environment,
    input.knownResources,
  )
  const blockers = isolation.ready ? [] : isolation.blockers

  let artifact: IndependentCandidateRuntimeBootstrapArtifact | null = null
  try {
    artifact = parseIndependentCandidateRuntimeBootstrapArtifact(
      input.rawArtifact,
      input.now,
    )
  } catch (error) {
    blockers.push(safeBootstrapBlocker(error))
  }

  if (blockers.length > 0 || artifact === null) {
    return {
      ready: false,
      productReady: false,
      blockers: [...new Set(blockers)],
      artifact: null,
    }
  }

  return { ready: true, productReady: false, blockers: [], artifact }
}

export function parseIndependentCandidateRuntimeBootstrapArtifact(
  raw: string,
  now = new Date(),
): IndependentCandidateRuntimeBootstrapArtifact {
  if (!raw || Buffer.byteLength(raw, 'utf8') > MAX_ARTIFACT_BYTES) {
    throw new Error('independent_candidate_bootstrap_artifact_invalid')
  }
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new Error('independent_candidate_bootstrap_artifact_invalid')
  }

  const record = strictRecord(value, [
    'candidate_id',
    'health',
    'object',
    'observed_at',
    'readiness',
    'runtime',
    'safety',
    'track',
    'version',
  ])
  if (
    record.object !== INDEPENDENT_CANDIDATE_BOOTSTRAP_OBJECT ||
    record.candidate_id !== INDEPENDENT_CANDIDATE_ID ||
    record.track !== INDEPENDENT_CANDIDATE_TRACK
  ) {
    throw new Error('independent_candidate_bootstrap_identity_invalid')
  }

  const runtime = strictRecord(record.runtime, ['language', 'ui'])
  if (runtime.language !== 'go' || runtime.ui !== 'react') {
    throw new Error('independent_candidate_bootstrap_runtime_invalid')
  }

  const health = strictRecord(record.health, ['path', 'status'])
  if (health.path !== '/healthz' || health.status !== 'healthy') {
    throw new Error('independent_candidate_bootstrap_health_invalid')
  }

  const readiness = strictRecord(record.readiness, ['checks', 'path', 'status'])
  if (readiness.path !== '/readyz' || readiness.status !== 'ready') {
    throw new Error('independent_candidate_bootstrap_readiness_invalid')
  }
  parseChecks(readiness.checks)

  const safety = strictRecord(record.safety, [
    'ledger_writes',
    'payment_side_effects',
    'provider_side_effects',
    'queue_side_effects',
    'session_writes',
  ])
  if (Object.values(safety).some((enabled) => enabled !== false)) {
    throw new Error('independent_candidate_bootstrap_side_effects_enabled')
  }

  const version = strictRecord(record.version, [
    'built_at',
    'path',
    'release',
    'revision',
  ])
  if (
    version.path !== '/version' ||
    typeof version.release !== 'string' ||
    !RELEASE.test(version.release) ||
    typeof version.revision !== 'string' ||
    !REVISION.test(version.revision)
  ) {
    throw new Error('independent_candidate_bootstrap_version_invalid')
  }

  const observedAt = exactDate(record.observed_at)
  const builtAt = exactDate(version.built_at)
  const nowMs = now.getTime()
  if (
    !Number.isFinite(nowMs) ||
    observedAt.getTime() > nowMs + MAX_CLOCK_SKEW_MS ||
    nowMs - observedAt.getTime() > MAX_OBSERVATION_AGE_MS ||
    builtAt.getTime() > observedAt.getTime()
  ) {
    throw new Error('independent_candidate_bootstrap_time_invalid')
  }

  const normalized = {
    candidate_id: INDEPENDENT_CANDIDATE_ID,
    health: { path: '/healthz', status: 'healthy' },
    object: INDEPENDENT_CANDIDATE_BOOTSTRAP_OBJECT,
    observed_at: observedAt.toISOString(),
    readiness: {
      checks: INDEPENDENT_CANDIDATE_BOOTSTRAP_CHECKS.map((name) => ({
        name,
        passed: true as const,
      })),
      path: '/readyz',
      status: 'ready',
    },
    runtime: { language: 'go', ui: 'react' },
    safety: {
      ledger_writes: false,
      payment_side_effects: false,
      provider_side_effects: false,
      queue_side_effects: false,
      session_writes: false,
    },
    track: INDEPENDENT_CANDIDATE_TRACK,
    version: {
      built_at: builtAt.toISOString(),
      path: '/version',
      release: version.release,
      revision: version.revision,
    },
  }
  const hashInput = JSON.stringify(normalized)

  return {
    hashInput,
    contentSha256: createHash('sha256').update(hashInput, 'utf8').digest('hex'),
    observedAt,
    release: version.release,
    revision: version.revision,
  }
}

export function safeBootstrapBlocker(error: unknown) {
  const message = error instanceof Error ? error.message : ''
  return /^independent_candidate_bootstrap_[a-z_]{1,80}$/.test(message)
    ? message
    : 'independent_candidate_bootstrap_artifact_invalid'
}

function parseChecks(value: unknown) {
  if (!Array.isArray(value) || value.length !== INDEPENDENT_CANDIDATE_BOOTSTRAP_CHECKS.length) {
    throw new Error('independent_candidate_bootstrap_checks_invalid')
  }
  const seen = new Set<BootstrapCheck>()
  for (const item of value) {
    const check = strictRecord(item, ['name', 'passed'])
    if (
      !INDEPENDENT_CANDIDATE_BOOTSTRAP_CHECKS.includes(check.name as BootstrapCheck) ||
      check.passed !== true ||
      seen.has(check.name as BootstrapCheck)
    ) {
      throw new Error('independent_candidate_bootstrap_checks_invalid')
    }
    seen.add(check.name as BootstrapCheck)
  }
  if (INDEPENDENT_CANDIDATE_BOOTSTRAP_CHECKS.some((name) => !seen.has(name))) {
    throw new Error('independent_candidate_bootstrap_checks_invalid')
  }
}

function strictRecord(value: unknown, allowedKeys: readonly string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('independent_candidate_bootstrap_artifact_invalid')
  }
  const record = value as Record<string, unknown>
  const allowed = new Set(allowedKeys)
  if (Object.keys(record).some((key) => !allowed.has(key))) {
    throw new Error('independent_candidate_bootstrap_unknown_field')
  }
  return record
}

function exactDate(value: unknown) {
  if (typeof value !== 'string') {
    throw new Error('independent_candidate_bootstrap_time_invalid')
  }
  const date = new Date(value)
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) {
    throw new Error('independent_candidate_bootstrap_time_invalid')
  }
  return date
}
