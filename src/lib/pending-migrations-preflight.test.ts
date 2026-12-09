import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  evaluatePendingMigrationsPreflight,
  inspectPendingMigrationReadability,
  PENDING_MIGRATION_BASENAMES,
  serializePendingMigrationsPreflight,
} from '../../scripts/check-pending-migrations-preflight'

const readableMigrations = PENDING_MIGRATION_BASENAMES.map((migration) => ({
  basename: migration,
  readable: true,
}))

describe('pending migrations PostgreSQL preflight', () => {
  it('accepts only a loopback PostgreSQL test or preview database', () => {
    const result = evaluatePendingMigrationsPreflight({
      databaseUrl: 'postgresql://local-user:local-password@127.0.0.2:5432/wheelrouter_test',
      migrations: readableMigrations,
    })

    expect(result).toEqual({
      blockers: [],
      effectiveTargetSource: 'database_url',
      migrations: readableMigrations,
      ready: true,
      target: 'loopback_test_or_preview',
    })
  })

  it('reports a missing DATABASE_URL without exposing a target', () => {
    expect(evaluatePendingMigrationsPreflight({ migrations: readableMigrations })).toMatchObject({
      blockers: [{ code: 'missing_database_url' }],
      effectiveTargetSource: 'unconfigured',
      ready: false,
      target: 'unconfigured',
    })
  })

  it('validates MIGRATION_DATABASE_URL as the effective migration target', () => {
    const result = evaluatePendingMigrationsPreflight({
      databaseUrl: 'postgresql://runtime:secret@db.example.com/gateway',
      migrationDatabaseUrl:
        'postgresql://migration:other-secret@localhost/gateway_preview',
      migrations: readableMigrations,
    })

    expect(result).toMatchObject({
      blockers: [],
      effectiveTargetSource: 'migration_database_url',
      ready: true,
      target: 'loopback_test_or_preview',
    })
    expect(JSON.stringify(serializePendingMigrationsPreflight(result))).not.toMatch(
      /runtime:secret|other-secret|localhost/,
    )
  })

  it('does not approve a safe DATABASE_URL when MIGRATION_DATABASE_URL is unsafe', () => {
    const result = evaluatePendingMigrationsPreflight({
      databaseUrl: 'postgresql://runtime:secret@localhost/gateway_test',
      migrationDatabaseUrl:
        'postgresql://migration:other-secret@db.example.com/gateway_production',
      migrations: readableMigrations,
    })

    expect(result).toMatchObject({
      effectiveTargetSource: 'migration_database_url',
      ready: false,
      target: 'unsafe',
    })
    expect(result.blockers).toEqual(
      expect.arrayContaining([
        { code: 'non_loopback_database_host' },
        { code: 'database_name_not_explicit_test_or_preview' },
      ]),
    )
  })

  it('mirrors migration execution when MIGRATION_DATABASE_URL is defined but empty', () => {
    const result = evaluatePendingMigrationsPreflight({
      databaseUrl: 'postgresql://localhost/gateway_test',
      migrationDatabaseUrl: '   ',
      migrations: readableMigrations,
    })

    expect(result).toMatchObject({
      blockers: [{ code: 'missing_database_url' }],
      effectiveTargetSource: 'migration_database_url',
      ready: false,
      target: 'unconfigured',
    })
  })

  it.each([
    ['postgresql://user:password@db.example.com/gateway_test', 'non_loopback_database_host'],
    ['postgresql://user:password@localhost/gateway_test?sslmode=require', 'query_or_fragment_not_allowed'],
    ['postgresql://user:password@localhost/gateway_test#credential', 'query_or_fragment_not_allowed'],
    ['postgresql://user:password@localhost/gateway', 'database_name_not_explicit_test_or_preview'],
    ['postgresql://user:password@localhost/contest', 'database_name_not_explicit_test_or_preview'],
    ['not a url', 'invalid_database_url'],
  ])('blocks unsafe target %#', (databaseUrl, code) => {
    const result = evaluatePendingMigrationsPreflight({
      databaseUrl,
      migrations: readableMigrations,
    })

    expect(result.ready).toBe(false)
    expect(result.target).toBe('unsafe')
    expect(result.blockers).toContainEqual({ code })
    expect(JSON.stringify(serializePendingMigrationsPreflight(result))).not.toContain(databaseUrl)
  })

  it('reports unreadable migrations by basename only', () => {
    const result = evaluatePendingMigrationsPreflight({
      databaseUrl: 'postgres://localhost/gateway_preview',
      migrations: [
        ...readableMigrations.slice(0, 3),
        { basename: '/secret/path/0102_observability_destination_audit_events.sql', readable: false },
      ],
    })

    expect(result.blockers).toContainEqual({
      code: 'migration_not_readable',
      migration: '0102_observability_destination_audit_events.sql',
    })
    expect(JSON.stringify(serializePendingMigrationsPreflight(result))).not.toContain('/secret/path')
  })

  it('checks all five expected migration files for readability', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'agw-migration-preflight-'))
    await Promise.all(
      PENDING_MIGRATION_BASENAMES.slice(0, 4).map((migration) =>
        writeFile(join(directory, migration), '-- test fixture\n'),
      ),
    )

    expect(await inspectPendingMigrationReadability(directory)).toEqual([
      ...readableMigrations.slice(0, 4),
      { basename: '0103_usage_guardrail_audit_counts.sql', readable: false },
    ])
  })

  it('serializes only safe classifications, basenames, and zero side effects', () => {
    const serialized = serializePendingMigrationsPreflight(
      evaluatePendingMigrationsPreflight({
        databaseUrl: 'postgresql://very-secret:do-not-print@localhost/gateway_test',
        migrations: readableMigrations,
      }),
    )

    expect(serialized).toEqual({
      blockers: [],
      database_connections: 0,
      effective_target_source: 'database_url',
      migrations: readableMigrations,
      mode: 'preflight',
      object: 'pending_migrations_postgres_acceptance',
      ready: true,
      target: 'loopback_test_or_preview',
    })
    expect(JSON.stringify(serialized)).not.toMatch(/very-secret|do-not-print|localhost/)
  })
})
