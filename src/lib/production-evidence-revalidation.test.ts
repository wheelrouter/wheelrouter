import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renamedProductionDatabaseUrl, rebindUnchangedMigrationEvidence } from '../../scripts/ci/revalidate-production-evidence'
import { PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS, PRODUCTION_MIGRATION_EVIDENCE_SCHEMA } from './production-migration-evidence'

const previous = 'a'.repeat(40)
const candidate = 'b'.repeat(40)
const evidence = {
  schema: PRODUCTION_MIGRATION_EVIDENCE_SCHEMA,
  status: 'accepted', environment: 'production', application_commit: previous,
  database_target_alias: 'neon-production',
  applied_migrations: [...PRODUCTION_MIGRATION_EVIDENCE_MIGRATIONS],
  backup_evidence_id: 'actual-backup', restore_evidence_id: 'actual-restore',
  change_window_id: 'approved-window', migration_operator: 'operator',
  rollback_owner: 'operator', backup_created_at: '2026-11-01T00:00:00Z',
  restore_tested_at: '2026-11-01T01:00:00Z', applied_at: '2026-11-01T02:00:00Z',
  change_window_starts_at: '2026-11-01T00:00:00Z', change_window_ends_at: '2026-11-01T03:00:00Z',
}
const bytes = JSON.stringify(evidence)
const digest = createHash('sha256').update(bytes).digest('hex')

describe('unchanged production migration revalidation', () => {
  it('changes only the verified old database name while preserving TLS and credentials', () => {
    const old = 'postgresql://fixture:fixture@postgres.example.com:5432/legacy_wheelrouter?sslmode=verify-full'
    expect(renamedProductionDatabaseUrl(old)).toBe(old.replace('/legacy_wheelrouter?', '/wheelrouter?'))
    expect(() => renamedProductionDatabaseUrl(old.replace('verify-full', 'disable'))).toThrow()
    expect(() => renamedProductionDatabaseUrl(old.replace('legacy_wheelrouter?', 'another?'))).toThrow()
  })
  it('preserves actual acceptance timestamps and changes only the application binding', () => {
    const result = rebindUnchangedMigrationEvidence(bytes, digest, candidate, '')
    expect(JSON.parse(result.bytes)).toEqual({ ...evidence, application_commit: candidate })
    expect(result.previousCommit).toBe(previous)
    expect(result.sha256).toBe(createHash('sha256').update(result.bytes).digest('hex'))
  })
  it.each(['drizzle/0108_new.sql', 'src/db/schema.ts', 'scripts/apply-sql-migrations.mjs'])(
    'rejects changed migration surfaces: %s', path => {
      expect(() => rebindUnchangedMigrationEvidence(bytes, digest, candidate, path)).toThrow('requires_new_acceptance')
    },
  )
  it('rejects pending evidence, corrupt bytes and invalid candidates', () => {
    expect(() => rebindUnchangedMigrationEvidence(bytes.replace('accepted', 'pending'), digest, candidate, '')).toThrow()
    expect(() => rebindUnchangedMigrationEvidence(`${bytes}\n`, digest, candidate, '')).toThrow('digest_mismatch')
    expect(() => rebindUnchangedMigrationEvidence(bytes, digest, 'main', '')).toThrow('candidate_invalid')
  })
  it('retains only opt-in read-only revalidation source, not an executable workflow', () => {
    expect(existsSync('.github/workflows/revalidate-production-evidence.yml')).toBe(false)
    const source = readFileSync('scripts/ci/revalidate-production-evidence.ts', 'utf8')
    expect(source).toContain('const targets = configuredOperationsTargets()')
    expect(source).toContain('await verifyDatabase()')
    expect(source).toContain('await verifyWorker()')
    expect(source).toContain('new_migrations_or_backup_claimed: false')
    expect(source).not.toMatch(/wrangler deploy|gh secret set|ep-shy-hill/)
  })
})
