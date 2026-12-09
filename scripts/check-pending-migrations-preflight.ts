import { constants } from 'node:fs'
import { access } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const PENDING_MIGRATION_BASENAMES = [
  '0099_fusion_runs.sql',
  '0100_provider_channel_billing_attribution.sql',
  '0101_observability_delivery_events.sql',
  '0102_observability_destination_audit_events.sql',
  '0103_usage_guardrail_audit_counts.sql',
] as const

export type MigrationReadability = {
  basename: string
  readable: boolean
}

export type PendingMigrationsPreflightBlocker =
  | { code: 'missing_database_url' }
  | { code: 'invalid_database_url' }
  | { code: 'unsupported_database_protocol' }
  | { code: 'non_loopback_database_host' }
  | { code: 'query_or_fragment_not_allowed' }
  | { code: 'database_name_not_explicit_test_or_preview' }
  | { code: 'migration_not_readable'; migration: string }

export type PendingMigrationsPreflight = {
  blockers: PendingMigrationsPreflightBlocker[]
  effectiveTargetSource:
    | 'migration_database_url'
    | 'database_url'
    | 'unconfigured'
  migrations: MigrationReadability[]
  ready: boolean
  target: 'loopback_test_or_preview' | 'unconfigured' | 'unsafe'
}

type PendingMigrationsPreflightInput = {
  databaseUrl?: string
  migrationDatabaseUrl?: string
  migrations: MigrationReadability[]
}

export function evaluatePendingMigrationsPreflight(
  input: PendingMigrationsPreflightInput,
): PendingMigrationsPreflight {
  const blockers: PendingMigrationsPreflightBlocker[] = []
  // Keep this precedence identical to apply-sql-migrations: a defined
  // MIGRATION_DATABASE_URL is the migration target, even when it trims empty.
  const migrationDatabaseUrl = input.migrationDatabaseUrl?.trim()
  const databaseUrl = migrationDatabaseUrl ?? input.databaseUrl?.trim()
  const effectiveTargetSource: PendingMigrationsPreflight['effectiveTargetSource'] =
    migrationDatabaseUrl !== undefined
      ? 'migration_database_url'
      : input.databaseUrl !== undefined
        ? 'database_url'
        : 'unconfigured'
  let target: PendingMigrationsPreflight['target'] = 'unsafe'

  if (!databaseUrl) {
    blockers.push({ code: 'missing_database_url' })
    target = 'unconfigured'
  } else {
    try {
      const parsed = new URL(databaseUrl)
      if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
        blockers.push({ code: 'unsupported_database_protocol' })
      }
      if (!isLoopbackHost(parsed.hostname)) {
        blockers.push({ code: 'non_loopback_database_host' })
      }
      if (parsed.search || parsed.hash) {
        blockers.push({ code: 'query_or_fragment_not_allowed' })
      }
      if (!isExplicitTestOrPreviewDatabase(parsed.pathname)) {
        blockers.push({ code: 'database_name_not_explicit_test_or_preview' })
      }
      if (blockers.length === 0) target = 'loopback_test_or_preview'
    } catch {
      blockers.push({ code: 'invalid_database_url' })
    }
  }

  for (const migration of input.migrations) {
    if (!migration.readable) {
      blockers.push({
        code: 'migration_not_readable',
        migration: basename(migration.basename),
      })
    }
  }

  return {
    blockers,
    effectiveTargetSource,
    migrations: input.migrations.map((migration) => ({
      basename: basename(migration.basename),
      readable: migration.readable,
    })),
    ready: blockers.length === 0,
    target,
  }
}

export function serializePendingMigrationsPreflight(
  result: PendingMigrationsPreflight,
) {
  return {
    blockers: result.blockers,
    database_connections: 0,
    effective_target_source: result.effectiveTargetSource,
    migrations: result.migrations,
    mode: 'preflight',
    object: 'pending_migrations_postgres_acceptance',
    ready: result.ready,
    target: result.target,
  }
}

export async function inspectPendingMigrationReadability(
  migrationDirectory: string,
): Promise<MigrationReadability[]> {
  return Promise.all(
    PENDING_MIGRATION_BASENAMES.map(async (migration) => {
      try {
        await access(join(migrationDirectory, migration), constants.R_OK)
        return { basename: migration, readable: true }
      } catch {
        return { basename: migration, readable: false }
      }
    }),
  )
}

function isLoopbackHost(hostname: string) {
  const normalized = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (normalized === 'localhost' || normalized === '::1') return true
  const parts = normalized.split('.')
  return parts.length === 4
    && parts[0] === '127'
    && parts.every((part) => /^\d+$/.test(part) && Number(part) <= 255)
}

function isExplicitTestOrPreviewDatabase(pathname: string) {
  let databaseName: string
  try {
    databaseName = decodeURIComponent(pathname.replace(/^\/+/, ''))
  } catch {
    return false
  }
  return (
    databaseName.length > 0
    && !databaseName.includes('/')
    && /(?:^|[_-])(test|preview)(?:$|[_-])/i.test(databaseName)
  )
}

async function main() {
  const scriptDirectory = dirname(fileURLToPath(import.meta.url))
  const migrations = await inspectPendingMigrationReadability(
    join(scriptDirectory, '..', 'drizzle'),
  )
  const result = evaluatePendingMigrationsPreflight({
    databaseUrl: process.env.DATABASE_URL,
    migrationDatabaseUrl: process.env.MIGRATION_DATABASE_URL,
    migrations,
  })
  process.stdout.write(`${JSON.stringify(serializePendingMigrationsPreflight(result))}\n`)
  if (!result.ready) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
