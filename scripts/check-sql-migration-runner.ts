import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const migrationStart = 0
const migrationFilePattern = /^(\d{4})_.+\.sql$/

const [drizzleEntries, typescriptRunnerSource, productionRunnerSource] = await Promise.all([
  readdir(join(process.cwd(), 'drizzle')),
  readFile(join(process.cwd(), 'scripts/apply-sql-migrations.ts'), 'utf8'),
  readFile(join(process.cwd(), 'scripts/apply-sql-migrations.mjs'), 'utf8'),
])

const expectedFiles = drizzleEntries
  .filter((file) => {
    const match = migrationFilePattern.exec(file)
    return match ? Number(match[1]) >= migrationStart : false
  })
  .sort()

const expectedSet = new Set(expectedFiles)
const runners = [
  ['scripts/apply-sql-migrations.ts', typescriptRunnerSource],
  ['scripts/apply-sql-migrations.mjs', productionRunnerSource],
] as const
const drift = runners.map(([path, source]) => {
  const configuredFiles = Array.from(
    source.matchAll(/["'](\d{4}_[^"']+\.sql)["']/g),
    (match) => match[1],
  ).sort()
  const configuredSet = new Set(configuredFiles)
  return {
    missing: expectedFiles.filter((file) => !configuredSet.has(file)),
    path,
    stale: configuredFiles.filter((file) => !expectedSet.has(file)),
  }
})

if (drift.some((runner) => runner.missing.length > 0 || runner.stale.length > 0)) {
  const lines = ['SQL migration runner drift detected.']

  for (const runner of drift) {
    if (runner.missing.length > 0) {
      lines.push('', `Missing from ${runner.path}:`, ...runner.missing.map((file) => `- ${file}`))
    }
    if (runner.stale.length > 0) {
      lines.push('', `Configured in ${runner.path} but not found in drizzle/:`, ...runner.stale.map((file) => `- ${file}`))
    }
  }

  throw new Error(lines.join('\n'))
}

for (const [path, source] of runners) {
  const requiredSafetyMarkers = [
    'MIGRATION_DATABASE_URL',
    'MIGRATION_REMOTE_AUTHORIZATION',
    'MIGRATION_EXPECTED_REMOTE_HOST',
    'apply-approved-remote-migrations',
    '_ai_gateway_migrations',
    'pg_advisory_lock',
    'createHash',
    'sha256',
    'lock_timeout',
    'statement_timeout',
    'MIGRATION_FILES must be a non-empty, unique, canonically ordered subset',
  ]
  const missingMarkers = requiredSafetyMarkers.filter(
    (marker) => !source.includes(marker),
  )

  if (missingMarkers.length > 0) {
    throw new Error(
      `${path} is missing migration safety markers: ${missingMarkers.join(', ')}`,
    )
  }

  const clientCreationIndex = source.indexOf('new Client')
  const remoteGuardMarkers = [
    'MIGRATION_REMOTE_AUTHORIZATION',
    'MIGRATION_EXPECTED_REMOTE_HOST',
    'apply-approved-remote-migrations',
  ]
  const guardRunsAfterClientCreation = remoteGuardMarkers.some((marker) => {
    const markerIndex = source.indexOf(marker)
    return markerIndex === -1 || markerIndex > clientCreationIndex
  })

  if (clientCreationIndex === -1 || guardRunsAfterClientCreation) {
    throw new Error(
      `${path} must validate remote migration authorization before creating the PostgreSQL client.`,
    )
  }

  const migrationFilesValidationIndex = source.indexOf(
    'MIGRATION_FILES must be a non-empty, unique, canonically ordered subset',
  )
  if (migrationFilesValidationIndex === -1 || migrationFilesValidationIndex > clientCreationIndex) {
    throw new Error(
      `${path} must validate the selected migration files before creating the PostgreSQL client.`,
    )
  }

  const unsafeDuplicateSuppressionMarkers = [
    'duplicateErrorCodes',
    'Skipped already-applied statement',
    "new Set(['42P07', '42701', '42710'])",
  ]
  const presentUnsafeMarkers = unsafeDuplicateSuppressionMarkers.filter(
    (marker) => source.includes(marker),
  )
  if (presentUnsafeMarkers.length > 0) {
    throw new Error(
      `${path} must not treat duplicate-object error codes as proof that an unrecorded migration is already applied: ${presentUnsafeMarkers.join(', ')}`,
    )
  }
}

console.log('SQL migration runner check passed.')
