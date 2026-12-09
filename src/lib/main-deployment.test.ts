import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

import {
  assertAppliedMigrations,
  assertCandidateCheckout,
  assertCurrentMain,
  assertMigrationEvidence,
  assertWorkerSecrets,
  configuredOperationsTargets,
  databaseOptions,
  verifyDatabase,
  verifyWorker,
  selectMainCandidate,
} from '../../scripts/ci/production-preflight'
import { checkPublicCi } from '../../scripts/ci/check-public-ci'
import {
  PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS,
  PRODUCTION_MIGRATION_EVIDENCE_SCHEMA,
} from './production-migration-evidence'

const commit = 'a'.repeat(40)
const repository = 'wheelrouter/wheelrouter'
const run = {
  event: 'push',
  status: 'completed',
  conclusion: 'success',
  head_branch: 'main',
  head_sha: commit,
  head_repository: { full_name: repository },
  path: '.github/workflows/ci.yml',
}
const databaseUrl = 'postgresql://fixture:fixture@postgres.example.com:5432/wheelrouter?sslmode=verify-full'

describe('main production deployment admission', () => {
  it('selects only a successful same-repository main push from CI', () => {
    expect(selectMainCandidate({ workflow_run: run }, repository)).toBe(commit)
  })

  it.each([
    { event: 'pull_request' }, { conclusion: 'failure' }, { conclusion: 'cancelled' },
    { status: 'in_progress' }, { head_branch: 'codex' }, { head_sha: 'main' },
    { path: '.github/workflows/other.yml' }, { head_repository: { full_name: 'other/repository' } },
  ])('rejects an ineligible run %j', change => {
    expect(() => selectMainCandidate({ workflow_run: { ...run, ...change } }, repository)).toThrow()
  })

  it('rejects an unexpected repository', () => {
    expect(() => selectMainCandidate({ workflow_run: run }, 'other/repository')).toThrow('wrong_repository')
  })

  it('rejects a wrong checkout or changed candidate source', () => {
    expect(() => assertCandidateCheckout(commit, `${commit}\n`, '')).not.toThrow()
    expect(() => assertCandidateCheckout(commit, 'b'.repeat(40), '')).toThrow('checkout_sha_mismatch')
    expect(() => assertCandidateCheckout(commit, commit, ' M src/routes/chat.tsx')).toThrow('candidate_source_changed')
    expect(() => assertCandidateCheckout(commit, commit, '?? src/new.ts')).toThrow('candidate_source_changed')
  })

  it('refuses failed reference reads and stale queued deployments', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ object: { sha: commit } })),
    )
    await expect(assertCurrentMain(commit, 'fixture-token', request)).resolves.toBeUndefined()
    expect(request.mock.calls[0][0]).toBe('https://api.github.com/repos/wheelrouter/wheelrouter/git/ref/heads/main')
    request.mockResolvedValueOnce(new Response(JSON.stringify({ object: { sha: 'b'.repeat(40) } })))
    await expect(assertCurrentMain(commit, 'fixture-token', request)).rejects.toThrow('candidate_superseded')
    request.mockResolvedValueOnce(new Response('{}', { status: 403 }))
    await expect(assertCurrentMain(commit, 'fixture-token', request)).rejects.toThrow('main_reference_unavailable')
  })

  it('pins the example database target and verifies TLS without URL overrides', () => {
    const options = databaseOptions(databaseUrl)
    expect(options.ssl).toEqual({ rejectUnauthorized: true })
    expect(new URL(options.connectionString).search).toBe('')
  })

  it('rejects the retired production database name in normal deployment admission', () => {
    expect(() => databaseOptions(databaseUrl.replace('/wheelrouter?', '/legacy_wheelrouter?'))).toThrow('production_database_target_or_tls_invalid')
    expect(() => databaseOptions(databaseUrl.replace('/wheelrouter?', '/legacy_wheelrouter?'), 'legacy_wheelrouter')).not.toThrow()
  })

  it.each([
    databaseUrl.replace('verify-full', 'require'),
    databaseUrl.replace('postgres.example.com', 'attacker.example'),
    databaseUrl.replace('/wheelrouter?', '/another_database?'),
    `${databaseUrl}&sslcert=untrusted`,
    `${databaseUrl}&sslmode=disable`,
    `${databaseUrl}#fragment`,
    databaseUrl.replace('fixture:fixture@', ''),
  ])('rejects a wrong database or unsafe TLS option', value => {
    expect(() => databaseOptions(value)).toThrow()
  })

  it('requires actual production checksums for every candidate migration', () => {
    const expected = [{ filename: '0107_supplier_dispatch_intent.sql', checksum: 'a'.repeat(64) }]
    expect(() => assertAppliedMigrations(expected, expected)).not.toThrow()
    expect(() => assertAppliedMigrations(expected, [])).toThrow('production_migration_missing_or_changed')
    expect(() => assertAppliedMigrations(expected, [{ ...expected[0], checksum: 'b'.repeat(64) }])).toThrow()
    expect(() => assertAppliedMigrations([], [])).toThrow('empty_migration_inventory')
  })

  it('requires the production invitation encryption key as well as existing secrets', () => {
    const names = ['BETTER_AUTH_SECRET', 'BYOK_ENCRYPTION_KEY', 'OBSERVABILITY_ENCRYPTION_KEY']
    expect(() => assertWorkerSecrets(names)).toThrow('WORKSPACE_INVITATION_ENCRYPTION_KEY')
    expect(() => assertWorkerSecrets([...names, 'WORKSPACE_INVITATION_ENCRYPTION_KEY'])).not.toThrow()
  })

  it('requires accepted migration evidence bound to the exact candidate bytes', () => {
    const evidence = JSON.stringify({
      schema: PRODUCTION_MIGRATION_EVIDENCE_SCHEMA,
      status: 'accepted',
      environment: 'production',
      application_commit: commit,
      database_target_alias: 'neon-production',
      applied_migrations: [...PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS],
      backup_evidence_id: 'reviewed-backup',
      restore_evidence_id: 'reviewed-restore',
      change_window_id: 'approved-window',
      migration_operator: 'operator',
      rollback_owner: 'operator',
      backup_created_at: '2026-11-01T00:00:00Z',
      restore_tested_at: '2026-11-01T01:00:00Z',
      applied_at: '2026-11-01T02:00:00Z',
      change_window_starts_at: '2026-11-01T00:00:00Z',
      change_window_ends_at: '2026-11-01T03:00:00Z',
    })
    const digest = createHash('sha256').update(evidence).digest('hex')
    expect(() => assertMigrationEvidence(evidence, digest, commit)).not.toThrow()
    expect(() => assertMigrationEvidence(evidence, digest, 'b'.repeat(40))).toThrow('wrong_commit')
    expect(() => assertMigrationEvidence(`${evidence}\n`, digest, commit)).toThrow('digest_mismatch')
    const pending = evidence.replace('"accepted"', '"pending"')
    expect(() => assertMigrationEvidence(pending, createHash('sha256').update(pending).digest('hex'), commit)).toThrow('not_accepted')
  })

  it('keeps public CI blocking and removes all hosted production workflows', () => {
    const ci = readFileSync('.github/workflows/ci.yml', 'utf8')
    expect(() => checkPublicCi(ci)).not.toThrow()
    for (const name of ['deploy.yml', 'revalidate-production-evidence.yml', 'hosted-smoke.yml']) {
      expect(existsSync(`.github/workflows/${name}`)).toBe(false)
    }
    for (const command of ['pnpm test', 'pnpm typecheck:all', 'pnpm build', 'pnpm build:cloudflare',
      'node --import tsx scripts/ci/check-source-contracts.ts']) {
      expect(() => checkPublicCi(ci.replace(`run: ${command}\n`, 'run: echo omitted\n'))).toThrow()
    }
    expect(() => checkPublicCi(ci.replace('run: pnpm test', 'continue-on-error: true\n        run: pnpm test'))).toThrow()
    expect(() => checkPublicCi(`${ci}\n# \${{ secrets.CLOUDFLARE_API_TOKEN }}\n`)).toThrow()
  })

  it('keeps all optional operations network paths disabled without explicit setup', async () => {
    vi.stubEnv('ENABLE_PRODUCTION_OPERATIONS', 'false')
    const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected network'))
    try {
      expect(() => configuredOperationsTargets()).toThrow('production_operations_disabled')
      await expect(assertCurrentMain(commit, 'fixture-token')).rejects.toThrow('production_operations_disabled')
      await expect(verifyDatabase()).rejects.toThrow('production_operations_disabled')
      await expect(verifyWorker()).rejects.toThrow('production_operations_disabled')
      expect(network).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllEnvs()
      network.mockRestore()
    }
  })

  it('requires explicit targets even when operations are opted in', () => {
    vi.stubEnv('ENABLE_PRODUCTION_OPERATIONS', 'true')
    vi.stubEnv('OPERATIONS_REPOSITORY', '')
    try {
      expect(() => configuredOperationsTargets()).toThrow('configuration_missing:OPERATIONS_REPOSITORY')
    } finally {
      vi.unstubAllEnvs()
    }
  })
})
