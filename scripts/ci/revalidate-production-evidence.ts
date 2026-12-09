import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  assertCandidateCheckout, assertCurrentMain, assertMigrationEvidence,
  configuredOperationsTargets, databaseOptions, EXAMPLE_TARGETS, verifyDatabase, verifyWorker,
} from './production-preflight'
import { validateProductionMigrationEvidence } from '../../src/lib/production-migration-evidence'

const migrationPaths = [
  'drizzle', 'src/db/schema.ts', 'scripts/apply-sql-migrations.ts',
  'scripts/apply-sql-migrations.mjs', 'src/lib/production-migration-evidence.ts',
]

export function renamedProductionDatabaseUrl(
  value: string,
  previousDatabase: string = EXAMPLE_TARGETS.previousDatabaseName,
  nextDatabase: string = EXAMPLE_TARGETS.databaseName,
  databaseHost: string = EXAMPLE_TARGETS.databaseHost,
): string {
  databaseOptions(value, previousDatabase, databaseHost)
  const url = new URL(value)
  url.pathname = `/${nextDatabase}`
  databaseOptions(url.toString(), nextDatabase, databaseHost)
  return url.toString()
}

export function rebindUnchangedMigrationEvidence(
  contents: string, digest: string, candidate: string, migrationDiff: string,
) {
  const original: unknown = JSON.parse(contents)
  if (!validateProductionMigrationEvidence(original).accepted ||
      typeof original !== 'object' || original === null ||
      !('application_commit' in original) || typeof original.application_commit !== 'string') {
    throw new Error('previous_migration_evidence_invalid')
  }
  assertMigrationEvidence(contents, digest, original.application_commit)
  if (migrationDiff.trim()) throw new Error('migration_surface_changed_requires_new_acceptance')
  if (!/^[0-9a-f]{40}$/.test(candidate)) throw new Error('candidate_invalid')
  // Preserve actual backup, restore, application and approved-window timestamps.
  // This is revalidation of unchanged migrations, not a new migration receipt.
  const evidence = { ...original, application_commit: candidate }
  const bytes = JSON.stringify(evidence)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  assertMigrationEvidence(bytes, sha256, candidate)
  return { bytes, sha256, previousCommit: original.application_commit }
}

async function main() {
  const targets = configuredOperationsTargets()
  if (process.env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
      process.env.GITHUB_REPOSITORY !== 'wheelrouter/wheelrouter') {
    throw new Error('untrusted_revalidation_invocation')
  }
  const candidate = process.env.REVALIDATION_COMMIT ?? ''
  const contents = process.env.PRODUCTION_MIGRATION_EVIDENCE_JSON ?? ''
  const digest = process.env.PRODUCTION_MIGRATION_EVIDENCE_SHA256 ?? ''
  const original: unknown = JSON.parse(contents)
  if (!validateProductionMigrationEvidence(original).accepted ||
      typeof original !== 'object' || original === null ||
      !('application_commit' in original) || typeof original.application_commit !== 'string') {
    throw new Error('previous_migration_evidence_invalid')
  }
  assertCandidateCheckout(candidate,
    execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }),
    execFileSync('git', ['status', '--porcelain', '--untracked-files=all', '--', '.', ':!.artifacts'], { encoding: 'utf8' }),
  )
  const diff = execFileSync('git', [
    'diff', '--name-only', original.application_commit, candidate, '--', ...migrationPaths,
  ], { encoding: 'utf8' })
  const result = rebindUnchangedMigrationEvidence(contents, digest, candidate, diff)
  await assertCurrentMain(candidate, process.env.GH_TOKEN ?? '', fetch, targets.repository)
  await verifyWorker()
  const directory = '.artifacts/production-evidence-revalidation'
  if (process.env.PREPARE_DATABASE_RENAME === 'true') {
    // This explicit preparatory mode alone may verify the old database.
    // Normal revalidation admits only the explicitly configured current target.
    const previousDatabase = process.env.OPERATIONS_PREVIOUS_DATABASE_NAME ?? ''
    if (!/^[A-Za-z0-9_]+$/.test(previousDatabase) || previousDatabase === targets.databaseName) {
      throw new Error('previous_database_name_invalid')
    }
    await verifyDatabase(previousDatabase)
    await assertCurrentMain(candidate, process.env.GH_TOKEN ?? '', fetch, targets.repository)
    const key = process.env.ENVIRONMENT_PUBLIC_KEY ?? ''
    const keyId = process.env.ENVIRONMENT_PUBLIC_KEY_ID ?? ''
    if (!/^[A-Za-z0-9+/]{43}=$/.test(key) || !/^\d+$/.test(keyId)) {
      throw new Error('environment_public_key_invalid')
    }
    const connection = renamedProductionDatabaseUrl(process.env.PRODUCTION_DATABASE_READONLY_URL ?? '',
      previousDatabase, targets.databaseName, targets.databaseHost)
    const encrypted = execFileSync('python3', ['-c', [
      'import sys,json,base64',
      'from nacl.public import PublicKey,SealedBox',
      'v=json.load(sys.stdin)',
      'print(base64.b64encode(SealedBox(PublicKey(base64.b64decode(v["key"]))).encrypt(v["value"].encode())).decode())',
    ].join(';')], {
      input: JSON.stringify({ key, value: connection }), encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim()
    await mkdir(directory, { recursive: true })
    await writeFile(`${directory}/encrypted-database-secret.json`, JSON.stringify({
      key_id: keyId, encrypted_value: encrypted,
    }))
    await writeFile(`${directory}/receipt.json`, JSON.stringify({
      ready: true, mode: 'prepare_database_rename', candidate,
      old_database_verified_read_only: true, from_database: previousDatabase,
      to_database: targets.databaseName, github_environment_key_id: keyId,
      checked_at: new Date().toISOString(), production_database_renamed: false,
      plaintext_credentials_exported: false,
    }, null, 2))
    console.log(JSON.stringify({ ready: true, mode: 'prepare_database_rename', candidate }))
    return
  }
  await verifyDatabase()
  await assertCurrentMain(candidate, process.env.GH_TOKEN ?? '', fetch, targets.repository)
  await mkdir(directory, { recursive: true })
  await writeFile(`${directory}/evidence.json`, result.bytes)
  await writeFile(`${directory}/receipt.json`, JSON.stringify({
    ready: true, candidate, previous_commit: result.previousCommit,
    sha256: result.sha256, checked_at: new Date().toISOString(),
    migration_surface_unchanged: true, production_inventory_verified_read_only: true,
    worker_prerequisites_verified: true, new_migrations_or_backup_claimed: false,
  }, null, 2))
  console.log(JSON.stringify({ ready: true, candidate, sha256: result.sha256 }))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    // DB/HTTP errors can include credentials; leave the old stored evidence intact.
    console.error(JSON.stringify({ ready: false, issue: 'production_evidence_revalidation_failed' }))
    process.exitCode = 1
  })
}
