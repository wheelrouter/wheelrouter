import { describe, expect, it } from 'vitest'
import {
  validateIndependentCandidateIsolation,
  type IndependentCandidateIsolationEnvironment,
  type KnownIsolationResources,
} from './independent-candidate-isolation'

function isolatedEnvironment(): IndependentCandidateIsolationEnvironment {
  return {
    INDEPENDENT_CANDIDATE_ID: 'wheelrouter-independent',
    INDEPENDENT_CANDIDATE_TRACK: 'R',
    INDEPENDENT_CANDIDATE_DATABASE_URL: 'postgresql://candidate:secret@127.0.0.1:55432/wheelrouter_r',
    INDEPENDENT_CANDIDATE_REDIS_URL: 'redis://:secret@127.0.0.1:56379/4',
    INDEPENDENT_CANDIDATE_STORAGE_NAMESPACE: 'wheelrouter-r.storage',
    INDEPENDENT_CANDIDATE_COOKIE_NAME: 'wheelrouter-r-session',
    INDEPENDENT_CANDIDATE_SESSION_SECRET: 'candidate-session-secret-at-least-32-characters',
    INDEPENDENT_CANDIDATE_PORT: '3100',
    INDEPENDENT_CANDIDATE_ORIGIN: 'http://127.0.0.1:3100',
    INDEPENDENT_CANDIDATE_PAYMENT_WEBHOOK_NAMESPACE: 'wheelrouter-r.webhooks',
    INDEPENDENT_CANDIDATE_PAYMENT_IDEMPOTENCY_NAMESPACE: 'wheelrouter-r.payments',
    INDEPENDENT_CANDIDATE_PROVIDER_SIDE_EFFECT_NAMESPACE: 'wheelrouter-r.providers',
  }
}

function knownResources(): KnownIsolationResources {
  return {
    databaseUrls: ['postgresql://native:other@127.0.0.1:5432/sub2api'],
    redisUrls: ['redis://:other@127.0.0.1:6379/0'],
    storageNamespaces: ['sub2api.storage'],
    cookieNames: ['agw_core_session', 'better-auth.session_token'],
    sessionSecrets: ['native-session-secret-at-least-32-characters'],
    origins: ['https://wheelrouter.example'],
    paymentWebhookNamespaces: ['native.webhooks'],
    paymentIdempotencyNamespaces: ['native.payments'],
    providerSideEffectNamespaces: ['native.providers'],
  }
}

describe('independent candidate isolation contract', () => {
  it('is not ready without explicit configuration', () => {
    const result = validateIndependentCandidateIsolation()
    expect(result.ready).toBe(false)
    expect(result.config).toBeNull()
    expect(result.blockers).toContain('missing:INDEPENDENT_CANDIDATE_DATABASE_URL')
    expect(result.blockers).toContain('missing:INDEPENDENT_CANDIDATE_PROVIDER_SIDE_EFFECT_NAMESPACE')
  })

  it('accepts a fully isolated R-track configuration', () => {
    const result = validateIndependentCandidateIsolation(isolatedEnvironment(), knownResources())
    expect(result).toMatchObject({
      ready: true,
      config: {
        candidateId: 'wheelrouter-independent',
        track: 'R',
        port: 3100,
        origin: 'http://127.0.0.1:3100',
      },
      blockers: [],
    })
  })

  it.each(['3000', '8088', '8091'])('rejects reserved track port %s and its origin', (port) => {
    const environment = {
      ...isolatedEnvironment(),
      INDEPENDENT_CANDIDATE_PORT: port,
      INDEPENDENT_CANDIDATE_ORIGIN: `http://127.0.0.1:${port}`,
    }
    const result = validateIndependentCandidateIsolation(environment, knownResources())
    expect(result.blockers).toContain('conflict:INDEPENDENT_CANDIDATE_PORT')
    expect(result.blockers).toContain('conflict:INDEPENDENT_CANDIDATE_ORIGIN')
  })

  it('requires the approved candidate identity and R track', () => {
    const result = validateIndependentCandidateIsolation({
      ...isolatedEnvironment(),
      INDEPENDENT_CANDIDATE_ID: 'native-fallback',
      INDEPENDENT_CANDIDATE_TRACK: 'N',
    }, knownResources())
    expect(result.blockers).toEqual(expect.arrayContaining([
      'invalid:INDEPENDENT_CANDIDATE_ID',
      'invalid:INDEPENDENT_CANDIDATE_TRACK',
    ]))
  })

  it('rejects every shared writable or external side-effect resource', () => {
    const known = knownResources()
    const result = validateIndependentCandidateIsolation({
      ...isolatedEnvironment(),
      INDEPENDENT_CANDIDATE_DATABASE_URL: 'postgresql://candidate:new-password@127.0.0.1:5432/sub2api?sslmode=require',
      INDEPENDENT_CANDIDATE_REDIS_URL: 'redis://:new-password@127.0.0.1:6379/0',
      INDEPENDENT_CANDIDATE_STORAGE_NAMESPACE: 'SUB2API.STORAGE',
      INDEPENDENT_CANDIDATE_COOKIE_NAME: 'AGW_CORE_SESSION',
      INDEPENDENT_CANDIDATE_SESSION_SECRET: known.sessionSecrets![0],
      INDEPENDENT_CANDIDATE_PAYMENT_WEBHOOK_NAMESPACE: 'NATIVE.WEBHOOKS',
      INDEPENDENT_CANDIDATE_PAYMENT_IDEMPOTENCY_NAMESPACE: 'NATIVE.PAYMENTS',
      INDEPENDENT_CANDIDATE_PROVIDER_SIDE_EFFECT_NAMESPACE: 'NATIVE.PROVIDERS',
    }, known)

    expect(result.blockers).toEqual(expect.arrayContaining([
      'conflict:INDEPENDENT_CANDIDATE_DATABASE_URL',
      'conflict:INDEPENDENT_CANDIDATE_REDIS_URL',
      'conflict:INDEPENDENT_CANDIDATE_STORAGE_NAMESPACE',
      'conflict:INDEPENDENT_CANDIDATE_COOKIE_NAME',
      'conflict:INDEPENDENT_CANDIDATE_SESSION_SECRET',
      'conflict:INDEPENDENT_CANDIDATE_PAYMENT_WEBHOOK_NAMESPACE',
      'conflict:INDEPENDENT_CANDIDATE_PAYMENT_IDEMPOTENCY_NAMESPACE',
      'conflict:INDEPENDENT_CANDIDATE_PROVIDER_SIDE_EFFECT_NAMESPACE',
    ]))
  })

  it('rejects a known application origin and a port mismatch', () => {
    const known = knownResources()
    const sharedOrigin = validateIndependentCandidateIsolation({
      ...isolatedEnvironment(),
      INDEPENDENT_CANDIDATE_PORT: '443',
      INDEPENDENT_CANDIDATE_ORIGIN: 'https://wheelrouter.example/',
    }, known)
    expect(sharedOrigin.blockers).toContain('conflict:INDEPENDENT_CANDIDATE_ORIGIN')

    const mismatch = validateIndependentCandidateIsolation({
      ...isolatedEnvironment(),
      INDEPENDENT_CANDIDATE_ORIGIN: 'http://127.0.0.1:3101',
    }, known)
    expect(mismatch.blockers).toContain('mismatch:INDEPENDENT_CANDIDATE_ORIGIN_PORT')
  })

  it('keeps candidate side-effect namespaces separate from each other', () => {
    const result = validateIndependentCandidateIsolation({
      ...isolatedEnvironment(),
      INDEPENDENT_CANDIDATE_PAYMENT_WEBHOOK_NAMESPACE: 'wheelrouter-r.shared',
      INDEPENDENT_CANDIDATE_PAYMENT_IDEMPOTENCY_NAMESPACE: 'wheelrouter-r.shared',
    }, knownResources())
    expect(result.blockers).toContain('conflict:INDEPENDENT_CANDIDATE_NAMESPACES')
  })

  it('does not include secret or resource values in blockers', () => {
    const environment = {
      ...isolatedEnvironment(),
      INDEPENDENT_CANDIDATE_SESSION_SECRET: 'short-secret',
      INDEPENDENT_CANDIDATE_DATABASE_URL: 'not-a-database-url',
    }
    const result = validateIndependentCandidateIsolation(environment, knownResources())
    const report = JSON.stringify(result.blockers)
    expect(report).not.toContain('short-secret')
    expect(report).not.toContain('not-a-database-url')
  })
})
