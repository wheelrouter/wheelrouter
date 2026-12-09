import { describe, expect, it } from 'vitest'
import {
  buildIndependentCandidateIsolationReadiness,
  collectKnownTrackResources,
} from '../../scripts/check-independent-candidate-isolation'

function isolatedEnvironment(): NodeJS.ProcessEnv {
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
    DATABASE_URL: 'postgresql://wheelrouter:other@127.0.0.1:5432/wheelrouter',
    REDIS_URL: 'redis://:other@127.0.0.1:6379/0',
    BETTER_AUTH_SECRET: 'wheelrouter-session-secret-at-least-32-characters',
    BETTER_AUTH_URL: 'http://localhost:3000',
    SUB2API_BASE_URL: 'http://127.0.0.1:8088/v1',
    SUB2API_MANAGED_API_BASE_URL: 'http://127.0.0.1:8091/api/v1',
  }
}

describe('independent candidate isolation readiness script', () => {
  it('is fail-closed when the candidate is not configured', () => {
    const report = buildIndependentCandidateIsolationReadiness({})
    expect(report.ready).toBe(false)
    expect(report.blockers).toContain('missing:INDEPENDENT_CANDIDATE_ID')
  })

  it('accepts a fully isolated candidate without exposing its configuration', () => {
    const environment = isolatedEnvironment()
    const report = buildIndependentCandidateIsolationReadiness(environment)
    expect(report).toEqual({
      object: 'independent_candidate_isolation_readiness',
      schema_version: 1,
      ready: true,
      blockers: [],
    })
    const serialized = JSON.stringify(report)
    expect(serialized).not.toContain(environment.INDEPENDENT_CANDIDATE_SESSION_SECRET)
    expect(serialized).not.toContain(environment.INDEPENDENT_CANDIDATE_DATABASE_URL)
    expect(serialized).not.toContain(environment.INDEPENDENT_CANDIDATE_REDIS_URL)
  })

  it('collects current, native, and managed origins without paths', () => {
    const resources = collectKnownTrackResources(isolatedEnvironment())
    expect(resources.origins).toEqual(expect.arrayContaining([
      'http://localhost:3000',
      'http://127.0.0.1:8088',
      'http://127.0.0.1:8091',
    ]))
  })

  it('reports a known-resource collision without returning its secret value', () => {
    const environment = isolatedEnvironment()
    environment.INDEPENDENT_CANDIDATE_SESSION_SECRET = environment.BETTER_AUTH_SECRET
    environment.INDEPENDENT_CANDIDATE_DATABASE_URL = environment.DATABASE_URL
    const report = buildIndependentCandidateIsolationReadiness(environment)
    expect(report.ready).toBe(false)
    expect(report.blockers).toEqual(expect.arrayContaining([
      'conflict:INDEPENDENT_CANDIDATE_DATABASE_URL',
      'conflict:INDEPENDENT_CANDIDATE_SESSION_SECRET',
    ]))
    expect(JSON.stringify(report)).not.toContain(environment.BETTER_AUTH_SECRET)
  })
})
