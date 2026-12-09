import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const rootDir = resolve(import.meta.dirname, '../..')
const scriptPath = resolve(rootDir, 'scripts/reconcile-managed-core.ts')
const runnerPath = resolve(rootDir, 'src/lib/managed-recovery-cli.ts')
const fixedFailure =
  'Managed recovery authorization failed before loading business modules.'
const requiredAuthorization = 'apply-approved-managed-recovery'
const remotePassword = 'managed-recovery-password-must-not-leak'
const remoteDatabaseUrl =
  `postgresql://managed_recovery:${remotePassword}@db.example.invalid/wheelrouter`

const businessModules = [
  '#/lib/payment-order.server',
  '#/lib/sub2api-managed-reconciliation.server',
  '#/lib/sub2api-managed-client.server',
  '#/lib/managed-recovery-lock.server',
] as const

function runApply(env: Record<string, string>) {
  return spawnSync(
    process.execPath,
    ['--import', 'tsx', 'scripts/reconcile-managed-core.ts', '--apply'],
    {
      cwd: rootDir,
      encoding: 'utf8',
      env: {
        ...process.env,
        DATABASE_URL: '',
        MANAGED_RECOVERY_EXPECTED_REMOTE_HOST: '',
        MANAGED_RECOVERY_REMOTE_AUTHORIZATION: '',
        ...env,
      },
      timeout: 10_000,
    },
  )
}

describe('managed recovery CLI authorization contract', () => {
  it('loads every database, Stripe, and Provider business module dynamically after the authorization gate', () => {
    const source = readFileSync(scriptPath, 'utf8')
    const gatePosition = source.indexOf(
      'evaluateManagedRecoveryRemoteAuthorization({',
    )

    expect(gatePosition).toBeGreaterThan(-1)

    for (const moduleName of businessModules) {
      expect(source).not.toMatch(
        new RegExp(`^import\\s.+from\\s+['\"]${moduleName}['\"]`, 'm'),
      )

      const dynamicImportPosition = source.indexOf(`import('${moduleName}')`)
      expect(dynamicImportPosition).toBeGreaterThan(gatePosition)
    }
  })

  it('keeps the recovery command incomplete while native usage remains pending', () => {
    const source = readFileSync(runnerPath, 'utf8')

    expect(source).toContain('payments.pending > 0')
    expect(source).toContain('usage.pending > 0')
    expect(source).toContain('usage.failed > 0')
    expect(source).not.toContain('payments.pending || usage.failed')
    expect(readFileSync(scriptPath, 'utf8')).toContain(
      'withLock: withManagedRecoveryLock',
    )
  })

  it.each([
    {
      databaseUrl: remoteDatabaseUrl,
      expectedHost: 'db.example.invalid',
      remoteAuthorization: '',
      scenario: 'the authorization token is missing',
    },
    {
      databaseUrl: remoteDatabaseUrl,
      expectedHost: 'db.example.invalid',
      remoteAuthorization: 'not-approved',
      scenario: 'the authorization token is incorrect',
    },
    {
      databaseUrl: remoteDatabaseUrl,
      expectedHost: '',
      remoteAuthorization: requiredAuthorization,
      scenario: 'the expected remote host is missing',
    },
    {
      databaseUrl: remoteDatabaseUrl,
      expectedHost: 'different.example.invalid',
      remoteAuthorization: requiredAuthorization,
      scenario: 'the expected remote host does not match',
    },
    {
      databaseUrl: `not-a-postgres-url-with-${remotePassword}`,
      expectedHost: 'db.example.invalid',
      remoteAuthorization: requiredAuthorization,
      scenario: 'the database URL is malformed',
    },
    {
      databaseUrl: '',
      expectedHost: 'db.example.invalid',
      remoteAuthorization: requiredAuthorization,
      scenario: 'the database URL is missing',
    },
  ])(
    'fails closed before business modules when $scenario',
    ({ databaseUrl, expectedHost, remoteAuthorization }) => {
      const result = runApply({
        DATABASE_URL: databaseUrl,
        MANAGED_RECOVERY_EXPECTED_REMOTE_HOST: expectedHost,
        MANAGED_RECOVERY_REMOTE_AUTHORIZATION: remoteAuthorization,
      })
      const output = `${result.stdout}${result.stderr}`

      expect(result.status).not.toBe(0)
      expect(result.stderr.trim()).toBe(fixedFailure)
      expect(output).not.toContain(remoteDatabaseUrl)
      expect(output).not.toContain(remotePassword)
      expect(output).not.toMatch(/ENOTFOUND|ECONN/)
    },
  )
})
