import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import {
  validateIndependentCandidateIsolation,
  type IndependentCandidateIsolationEnvironment,
  type KnownIsolationResources,
} from '../src/lib/independent-candidate-isolation'

const CANDIDATE_ENV_KEYS = [
  'INDEPENDENT_CANDIDATE_ID',
  'INDEPENDENT_CANDIDATE_TRACK',
  'INDEPENDENT_CANDIDATE_DATABASE_URL',
  'INDEPENDENT_CANDIDATE_REDIS_URL',
  'INDEPENDENT_CANDIDATE_STORAGE_NAMESPACE',
  'INDEPENDENT_CANDIDATE_COOKIE_NAME',
  'INDEPENDENT_CANDIDATE_SESSION_SECRET',
  'INDEPENDENT_CANDIDATE_PORT',
  'INDEPENDENT_CANDIDATE_ORIGIN',
  'INDEPENDENT_CANDIDATE_PAYMENT_WEBHOOK_NAMESPACE',
  'INDEPENDENT_CANDIDATE_PAYMENT_IDEMPOTENCY_NAMESPACE',
  'INDEPENDENT_CANDIDATE_PROVIDER_SIDE_EFFECT_NAMESPACE',
] as const satisfies readonly (keyof IndependentCandidateIsolationEnvironment)[]

function present(environment: NodeJS.ProcessEnv, keys: readonly string[]) {
  return keys.map((key) => environment[key]?.trim()).filter((value): value is string => Boolean(value))
}

function origins(environment: NodeJS.ProcessEnv, keys: readonly string[]) {
  return present(environment, keys).flatMap((value) => {
    try {
      return [new URL(value).origin]
    } catch {
      return []
    }
  })
}

export function collectKnownTrackResources(environment: NodeJS.ProcessEnv): KnownIsolationResources {
  return {
    databaseUrls: present(environment, [
      'DATABASE_URL',
      'MIGRATION_DATABASE_URL',
      'STRIPE_ACCEPTANCE_TEST_DATABASE_URL',
      'SUB2API_DATABASE_URL',
      'SUB2API_MANAGED_DATABASE_URL',
    ]),
    redisUrls: present(environment, ['REDIS_URL', 'SUB2API_REDIS_URL', 'SUB2API_MANAGED_REDIS_URL']),
    storageNamespaces: [
      'wheelrouter.storage',
      'sub2api.storage',
      'sub2api-managed.storage',
      ...present(environment, [
        'STORAGE_NAMESPACE',
        'FILES_STORAGE_NAMESPACE',
        'SUB2API_STORAGE_NAMESPACE',
        'SUB2API_MANAGED_STORAGE_NAMESPACE',
      ]),
    ],
    cookieNames: [
      'better-auth.session_token',
      '__Secure-better-auth.session_token',
      'agw_core_session',
      '__Host-agw_core_session',
      'agw_core_2fa',
      '__Host-agw_core_2fa',
      ...present(environment, [
        'SESSION_COOKIE_NAME',
        'SUB2API_SESSION_COOKIE_NAME',
        'SUB2API_MANAGED_COOKIE_NAME',
      ]),
    ],
    sessionSecrets: present(environment, [
      'BETTER_AUTH_SECRET',
      'SUB2API_SESSION_SECRET',
      'SUB2API_JWT_SECRET',
      'SUB2API_MANAGED_SECRET',
    ]),
    origins: origins(environment, [
      'BETTER_AUTH_URL',
      'SMOKE_BASE_URL',
      'SUB2API_BASE_URL',
      'SUB2API_USER_API_BASE_URL',
      'SUB2API_MANAGED_API_BASE_URL',
    ]),
    paymentWebhookNamespaces: [
      'wheelrouter.stripe.webhooks',
      'sub2api.stripe.webhooks',
      'sub2api-managed.stripe.webhooks',
      ...present(environment, [
        'PAYMENT_WEBHOOK_NAMESPACE',
        'SUB2API_PAYMENT_WEBHOOK_NAMESPACE',
        'SUB2API_MANAGED_PAYMENT_WEBHOOK_NAMESPACE',
      ]),
    ],
    paymentIdempotencyNamespaces: [
      'wheelrouter.stripe.idempotency',
      'sub2api.stripe.idempotency',
      'sub2api-managed.stripe.idempotency',
      ...present(environment, [
        'PAYMENT_IDEMPOTENCY_NAMESPACE',
        'SUB2API_PAYMENT_IDEMPOTENCY_NAMESPACE',
        'SUB2API_MANAGED_PAYMENT_IDEMPOTENCY_NAMESPACE',
      ]),
    ],
    providerSideEffectNamespaces: [
      'wheelrouter.providers',
      'sub2api.providers',
      'sub2api-managed.providers',
      ...present(environment, [
        'PROVIDER_SIDE_EFFECT_NAMESPACE',
        'SUB2API_PROVIDER_SIDE_EFFECT_NAMESPACE',
        'SUB2API_MANAGED_PROVIDER_SIDE_EFFECT_NAMESPACE',
      ]),
    ],
  }
}

export function buildIndependentCandidateIsolationReadiness(environment: NodeJS.ProcessEnv) {
  const candidate = independentCandidateIsolationEnvironment(environment)
  const validation = validateIndependentCandidateIsolation(
    candidate,
    collectKnownTrackResources(environment),
  )

  return {
    object: 'independent_candidate_isolation_readiness' as const,
    schema_version: 1 as const,
    ready: validation.ready,
    blockers: validation.blockers,
  }
}

export function independentCandidateIsolationEnvironment(environment: NodeJS.ProcessEnv) {
  return Object.fromEntries(
    CANDIDATE_ENV_KEYS.map((key) => [key, environment[key]]),
  ) as IndependentCandidateIsolationEnvironment
}

function main() {
  const report = buildIndependentCandidateIsolationReadiness(process.env)
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  if (!report.ready) process.exitCode = 1
}

if (typeof process.argv[1] === 'string' && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
