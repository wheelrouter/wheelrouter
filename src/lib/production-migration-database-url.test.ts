import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const rootDir = resolve(import.meta.dirname, '../..')
const remoteDatabasePassword = 'remote-migration-password-must-not-leak'
const remoteDatabaseUrl =
  `postgresql://migration_user:${remoteDatabasePassword}@db.example.invalid/wheelrouter`
const requiredRemoteAuthorization = 'apply-approved-remote-migrations'
const unreachableLocalDatabaseUrl =
  'postgresql://migration_user:local-test-password@127.0.0.1:1/wheelrouter'
const invalidMigrationFilesError =
  'MIGRATION_FILES must be a non-empty, unique, canonically ordered subset of the approved migration list.'

const runners = [
  {
    args: ['--import', 'tsx', 'scripts/apply-sql-migrations.ts'],
    name: 'TypeScript runner',
  },
  {
    args: ['scripts/apply-sql-migrations.mjs'],
    name: 'production runner',
  },
] as const

describe('production migration database URL', () => {
  it.each([
    'scripts/apply-sql-migrations.ts',
    'scripts/apply-sql-migrations.mjs',
  ])('%s fails closed on unrecorded duplicate-object errors', (runnerPath) => {
    const source = readFileSync(resolve(rootDir, runnerPath), 'utf8')

    expect(source).not.toContain('duplicateErrorCodes')
    expect(source).not.toContain('Skipped already-applied statement')
    expect(source).not.toContain("new Set(['42P07', '42701', '42710'])")
    expect(source).toContain('await client.query(statement)')
    expect(source).toContain("await client.query('rollback')")
    expect(source).toContain('throw error')
  })

  it('fails before connecting when the direct migration URL is missing', () => {
    const result = spawnSync(
      process.execPath,
      ['scripts/apply-sql-migrations.mjs'],
      {
        cwd: rootDir,
        encoding: 'utf8',
        env: {
          ...process.env,
          DATABASE_URL: 'postgresql://runtime-pool.invalid/app',
          MIGRATION_DATABASE_URL: '',
          NODE_ENV: 'production',
        },
      },
    )

    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain(
      'MIGRATION_DATABASE_URL is required in production',
    )
    expect(result.stderr).not.toContain('ENOTFOUND')
  })

  for (const runner of runners) {
    it.each([
      {
        authorization: '',
        expectedHost: 'db.example.invalid',
        scenario: 'authorization token is missing',
      },
      {
        authorization: 'not-approved',
        expectedHost: 'db.example.invalid',
        scenario: 'authorization token is incorrect',
      },
      {
        authorization: requiredRemoteAuthorization,
        expectedHost: '',
        scenario: 'expected host is missing',
      },
      {
        authorization: requiredRemoteAuthorization,
        expectedHost: 'different.example.invalid',
        scenario: 'expected host does not match',
      },
    ])(
      `${runner.name} fails before connecting when $scenario`,
      ({ authorization, expectedHost }) => {
        const result = spawnSync(process.execPath, runner.args, {
          cwd: rootDir,
          encoding: 'utf8',
          env: {
            ...process.env,
            DATABASE_URL: '',
            MIGRATION_DATABASE_URL: remoteDatabaseUrl,
            MIGRATION_EXPECTED_REMOTE_HOST: expectedHost,
            MIGRATION_REMOTE_AUTHORIZATION: authorization,
            NODE_ENV: 'production',
          },
        })

        expect(result.status).not.toBe(0)
        expect(result.stderr).toContain('Remote migration authorization')
        expect(result.stderr).not.toContain(remoteDatabaseUrl)
        expect(result.stderr).not.toContain(remoteDatabasePassword)
        expect(result.stderr).not.toMatch(/ENOTFOUND|ECONN/)
      },
    )

    it.each([
      {
        migrationFiles: '../drizzle/0000_mysterious_hairball.sql',
        scenario: 'an entry traverses outside the migrations directory',
      },
      {
        migrationFiles: '9999_unknown.sql',
        scenario: 'an unknown SQL filename is requested',
      },
      {
        migrationFiles:
          '0000_mysterious_hairball.sql,0000_mysterious_hairball.sql',
        scenario: 'a migration filename is duplicated',
      },
      {
        migrationFiles: '0001_brave_sage.sql,0000_mysterious_hairball.sql',
        scenario: 'registered migrations are out of order',
      },
      {
        migrationFiles: '',
        scenario: 'the explicit migration list is empty',
      },
      {
        migrationFiles: ' , , ',
        scenario: 'the explicit migration list contains only commas',
      },
    ])(
      `${runner.name} fails before connecting when $scenario`,
      ({ migrationFiles }) => {
        const result = spawnSync(process.execPath, runner.args, {
          cwd: rootDir,
          encoding: 'utf8',
          env: {
            ...process.env,
            DATABASE_URL: '',
            MIGRATION_DATABASE_URL: unreachableLocalDatabaseUrl,
            MIGRATION_FILES: migrationFiles,
            NODE_ENV: 'production',
          },
        })

        expect(result.status).not.toBe(0)
        expect(result.stderr).toContain(invalidMigrationFilesError)
        expect(result.stderr).not.toMatch(/ECONNREFUSED|ENOTFOUND/)
      },
    )
  }
})
