import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { buildIndependentCandidateRuntimeBootstrapReadiness } from '../../scripts/check-independent-candidate-runtime-bootstrap'
import {
  evaluateIndependentCandidateRuntimeBootstrap,
  INDEPENDENT_CANDIDATE_BOOTSTRAP_CHECKS,
} from './independent-candidate-runtime-bootstrap'

const NOW = new Date('2026-09-22T08:05:00.000Z')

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
  }
}

function artifact(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    object: 'wheelrouter.independent-candidate-bootstrap.v1',
    candidate_id: 'wheelrouter-independent',
    track: 'R',
    observed_at: '2026-09-22T08:04:00.000Z',
    runtime: { language: 'go', ui: 'react' },
    health: { path: '/healthz', status: 'healthy' },
    readiness: {
      path: '/readyz',
      status: 'ready',
      checks: INDEPENDENT_CANDIDATE_BOOTSTRAP_CHECKS.map((name) => ({ name, passed: true })),
    },
    version: {
      path: '/version',
      release: '0.0.1-e0b',
      revision: 'a'.repeat(40),
      built_at: '2026-09-22T08:00:00.000Z',
    },
    safety: {
      ledger_writes: false,
      session_writes: false,
      payment_side_effects: false,
      provider_side_effects: false,
      queue_side_effects: false,
    },
    ...overrides,
  })
}

describe('independent candidate runtime bootstrap contract', () => {
  it('accepts a fresh read-only Go/React bootstrap but never claims product readiness', () => {
    const result = evaluateIndependentCandidateRuntimeBootstrap({
      rawArtifact: artifact(),
      environment: isolatedEnvironment(),
      now: NOW,
    })
    expect(result.ready).toBe(true)
    expect(result.productReady).toBe(false)
    if (!result.ready) throw new Error('expected bootstrap readiness')
    expect(result.artifact.contentSha256).toMatch(/^[a-f0-9]{64}$/)
  })

  it('fails closed when isolation is absent even if the artifact looks healthy', () => {
    const result = evaluateIndependentCandidateRuntimeBootstrap({
      rawArtifact: artifact(),
      environment: {},
      now: NOW,
    })
    expect(result.ready).toBe(false)
    expect(result.blockers).toContain('missing:INDEPENDENT_CANDIDATE_DATABASE_URL')
  })

  it.each([
    ['ledger writer', { safety: { ledger_writes: true, session_writes: false, payment_side_effects: false, provider_side_effects: false, queue_side_effects: false } }],
    ['session writer', { safety: { ledger_writes: false, session_writes: true, payment_side_effects: false, provider_side_effects: false, queue_side_effects: false } }],
    ['stale observation', { observed_at: '2026-09-22T07:00:00.000Z' }],
  ])('rejects %s', (_label, override) => {
    const result = evaluateIndependentCandidateRuntimeBootstrap({
      rawArtifact: artifact(override),
      environment: isolatedEnvironment(),
      now: NOW,
    })
    expect(result.ready).toBe(false)
  })

  it('requires an explicit bounded artifact file and returns no resource secrets', async () => {
    const missing = await buildIndependentCandidateRuntimeBootstrapReadiness([], isolatedEnvironment(), NOW)
    expect(missing.ready).toBe(false)
    expect(missing.product_ready).toBe(false)

    const directory = await mkdtemp(join(tmpdir(), 'candidate-bootstrap-'))
    const file = join(directory, 'bootstrap.json')
    await writeFile(file, artifact(), 'utf8')
    const report = await buildIndependentCandidateRuntimeBootstrapReadiness(
      ['--file', file],
      isolatedEnvironment(),
      NOW,
    )
    expect(report.ready).toBe(true)
    expect(report.product_ready).toBe(false)
    const serialized = JSON.stringify(report)
    expect(serialized).not.toContain('candidate-session-secret')
    expect(serialized).not.toContain('postgresql://')
    expect(serialized).not.toContain('redis://')
  })
})
