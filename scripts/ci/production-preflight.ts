import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from 'pg'

import { validateProductionMigrationEvidence } from '../../src/lib/production-migration-evidence'

// Optional operator reference, not a public CI/deployment entrypoint.
// Reserved examples are deliberately unusable until an operator configures targets.
export const EXAMPLE_TARGETS = {
  repository: 'wheelrouter/wheelrouter',
  accountId: '00000000000000000000000000000000',
  databaseHost: 'postgres.example.com',
  databaseName: 'wheelrouter',
  previousDatabaseName: 'legacy_wheelrouter',
  workerName: 'wheelrouter-example',
  authOrigin: 'https://wheelrouter.example.com',
  hyperdriveId: '00000000000000000000000000000000',
} as const

export function configuredOperationsTargets() {
  requireCondition(process.env.ENABLE_PRODUCTION_OPERATIONS === 'true', 'production_operations_disabled')
  const targets = {
    repository: requiredEnvironment('OPERATIONS_REPOSITORY'),
    accountId: requiredEnvironment('OPERATIONS_ACCOUNT_ID'),
    databaseHost: requiredEnvironment('OPERATIONS_DATABASE_HOST'),
    databaseName: requiredEnvironment('OPERATIONS_DATABASE_NAME'),
    workerName: requiredEnvironment('OPERATIONS_WORKER_NAME'),
    authOrigin: requiredEnvironment('OPERATIONS_AUTH_ORIGIN'),
    hyperdriveId: requiredEnvironment('OPERATIONS_HYPERDRIVE_ID'),
  }
  requireCondition(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(targets.repository), 'operations_repository_invalid')
  requireCondition(/^[0-9a-f]{32}$/.test(targets.accountId) && targets.accountId !== EXAMPLE_TARGETS.accountId &&
    /^[0-9a-f]{32}$/.test(targets.hyperdriveId) && targets.hyperdriveId !== EXAMPLE_TARGETS.hyperdriveId,
    'operations_resource_id_invalid')
  requireCondition(/^[a-z0-9.-]+$/.test(targets.databaseHost) &&
    !/(?:^|\.)example\.(?:com|net|org)$/.test(targets.databaseHost) &&
    !/\.(?:example|invalid)$/.test(targets.databaseHost), 'operations_database_host_invalid')
  requireCondition(/^[A-Za-z0-9_]+$/.test(targets.databaseName) &&
    /^[a-z0-9-]+$/.test(targets.workerName), 'operations_target_name_invalid')
  const origin = new URL(targets.authOrigin)
  requireCondition(origin.protocol === 'https:' && origin.origin === targets.authOrigin &&
    !/(?:^|\.)example\.(?:com|net|org)$/.test(origin.hostname) &&
    !/\.(?:example|invalid)$/.test(origin.hostname), 'operations_auth_origin_invalid')
  return targets
}
const REQUIRED_WORKER_SECRETS = [
  'BETTER_AUTH_SECRET',
  'BYOK_ENCRYPTION_KEY',
  'OBSERVABILITY_ENCRYPTION_KEY',
  'WORKSPACE_INVITATION_ENCRYPTION_KEY',
] as const

class PreflightError extends Error {}

function requireCondition(condition: unknown, code: string): asserts condition {
  if (!condition) throw new PreflightError(code)
}

function record(value: unknown): Record<string, unknown> {
  requireCondition(typeof value === 'object' && value !== null && !Array.isArray(value), 'invalid_response')
  return value as Record<string, unknown>
}

export function selectMainCandidate(event: unknown, repository: string, expectedRepository: string = EXAMPLE_TARGETS.repository): string {
  requireCondition(repository === expectedRepository, 'wrong_repository')
  const run = record(record(event).workflow_run)
  requireCondition(
    run.event === 'push' &&
    run.status === 'completed' &&
    run.conclusion === 'success' &&
    run.head_branch === 'main' &&
    run.path === '.github/workflows/ci.yml' &&
    record(run.head_repository).full_name === repository,
    'untrusted_ci_run',
  )
  requireCondition(typeof run.head_sha === 'string' && /^[0-9a-f]{40}$/.test(run.head_sha), 'invalid_candidate_sha')
  return run.head_sha
}

export function assertCandidateCheckout(commit: string, head: string, sourceChanges: string): void {
  requireCondition(head.trim() === commit, 'checkout_sha_mismatch')
  requireCondition(!sourceChanges.trim(), 'candidate_source_changed')
}

export function assertMigrationEvidence(contents: string, digest: string, commit: string): void {
  requireCondition(/^[0-9a-f]{64}$/.test(digest), 'migration_evidence_digest_missing')
  requireCondition(createHash('sha256').update(contents).digest('hex') === digest, 'migration_evidence_digest_mismatch')
  const evidence: unknown = JSON.parse(contents)
  requireCondition(validateProductionMigrationEvidence(evidence).accepted, 'migration_evidence_not_accepted')
  requireCondition(record(evidence).application_commit === commit, 'migration_evidence_wrong_commit')
}

export function databaseOptions(value: string, expectedDatabase: string = EXAMPLE_TARGETS.databaseName, expectedHost: string = EXAMPLE_TARGETS.databaseHost): {
  connectionString: string
  ssl: { rejectUnauthorized: true }
} {
  const url = new URL(value)
  requireCondition(
    (url.protocol === 'postgresql:' || url.protocol === 'postgres:') &&
    url.hostname === expectedHost &&
    (!url.port || url.port === '5432') &&
    url.pathname === `/${expectedDatabase}` &&
    Boolean(url.username) && Boolean(url.password) &&
    !url.hash &&
    [...url.searchParams].length === 1 &&
    url.searchParams.get('sslmode') === 'verify-full',
    'production_database_target_or_tls_invalid',
  )
  // Do not let connection-string options override certificate verification.
  url.search = ''
  return { connectionString: url.toString(), ssl: { rejectUnauthorized: true } }
}

export function assertAppliedMigrations(
  expected: ReadonlyArray<{ filename: string; checksum: string }>,
  rows: ReadonlyArray<{ filename: string; checksum: string }>,
): void {
  const applied = new Map(rows.map(row => [row.filename, row.checksum]))
  requireCondition(expected.length > 0, 'empty_migration_inventory')
  for (const migration of expected) {
    requireCondition(applied.get(migration.filename) === migration.checksum, `production_migration_missing_or_changed:${migration.filename}`)
  }
}

export function assertWorkerSecrets(names: readonly string[]): void {
  for (const name of REQUIRED_WORKER_SECRETS) {
    requireCondition(names.includes(name), `production_worker_secret_missing:${name}`)
  }
}

function requiredEnvironment(name: string): string {
  const value = process.env[name]
  requireCondition(typeof value === 'string' && value.trim().length > 0, `configuration_missing:${name}`)
  return value
}

export async function assertCurrentMain(
  commit: string,
  token: string,
  request: typeof fetch = fetch,
  repository: string = EXAMPLE_TARGETS.repository,
): Promise<void> {
  if (request === fetch) {
    requireCondition(repository === configuredOperationsTargets().repository, 'wrong_repository')
  }
  requireCondition(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository), 'wrong_repository')
  const response = await request(
    'https://api.github.com/repos/wheelrouter/wheelrouter/git/ref/heads/main',
    {
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: AbortSignal.timeout(15_000),
    },
  )
  requireCondition(response.ok, 'main_reference_unavailable')
  const body = record(await response.json())
  requireCondition(record(body.object).sha === commit, 'candidate_superseded')
}

export async function verifyDatabase(
  expectedDatabase?: string,
): Promise<void> {
  const targets = configuredOperationsTargets()
  const filenames = (await readdir('drizzle')).filter(name => /^\d{4}_.+\.sql$/.test(name)).sort()
  const expected = await Promise.all(filenames.map(async filename => ({
    filename,
    checksum: createHash('sha256').update(await readFile(`drizzle/${filename}`)).digest('hex'),
  })))
  const client = new Client({
    ...databaseOptions(requiredEnvironment('PRODUCTION_DATABASE_READONLY_URL'), expectedDatabase ?? targets.databaseName, targets.databaseHost),
    connectionTimeoutMillis: 10_000,
    statement_timeout: 10_000,
    query_timeout: 15_000,
    application_name: 'ai-gateway-deployment-preflight',
  })
  try {
    await client.connect()
    await client.query('BEGIN READ ONLY')
    const result = await client.query<{ filename: string; checksum: string }>(
      'SELECT filename, checksum FROM "_ai_gateway_migrations"',
    )
    assertAppliedMigrations(expected, result.rows)
    await client.query('ROLLBACK')
  } finally {
    await client.end()
  }
}

export async function verifyWorker(): Promise<void> {
  const targets = configuredOperationsTargets()
  requireCondition(requiredEnvironment('CLOUDFLARE_ACCOUNT_ID') === targets.accountId, 'wrong_cloudflare_account')
  const config = record(JSON.parse(await readFile('wrangler.jsonc', 'utf8')))
  requireCondition(
    config.name === targets.workerName &&
    record(config.vars).BETTER_AUTH_URL === targets.authOrigin,
    'wrong_worker_target',
  )
  requireCondition(
    Array.isArray(config.hyperdrive) && config.hyperdrive.length === 1 &&
    record(config.hyperdrive[0]).binding === 'HYPERDRIVE' &&
    record(config.hyperdrive[0]).id === targets.hyperdriveId,
    'wrong_hyperdrive_target',
  )
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${targets.accountId}/workers/scripts/${targets.workerName}/secrets`,
    {
      headers: { authorization: `Bearer ${requiredEnvironment('CLOUDFLARE_API_TOKEN')}` },
      signal: AbortSignal.timeout(15_000),
    },
  )
  requireCondition(response.ok, 'worker_secrets_unavailable')
  const body = record(await response.json())
  requireCondition(body.success === true && Array.isArray(body.result), 'worker_secrets_unavailable')
  const names = body.result.map(item => record(item).name)
  requireCondition(names.every(name => typeof name === 'string'), 'worker_secrets_invalid')
  assertWorkerSecrets(names as string[])
}

async function main(): Promise<void> {
  const targets = configuredOperationsTargets()
  requireCondition(
    process.env.GITHUB_EVENT_NAME === 'workflow_run' &&
    (process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === '--candidate-only')),
    'invalid_deployment_invocation',
  )
  const event: unknown = JSON.parse(await readFile(requiredEnvironment('GITHUB_EVENT_PATH'), 'utf8'))
  const commit = selectMainCandidate(event, requiredEnvironment('GITHUB_REPOSITORY'), targets.repository)
  requireCondition(requiredEnvironment('DEPLOYMENT_COMMIT') === commit, 'candidate_sha_mismatch')
  assertCandidateCheckout(
    commit,
    execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }),
    execFileSync('git', ['status', '--porcelain', '--untracked-files=all', '--', '.', ':!.artifacts'], { encoding: 'utf8' }),
  )
  await assertCurrentMain(commit, requiredEnvironment('GH_TOKEN'), fetch, targets.repository)
  if (process.argv[2] !== '--candidate-only') {
    assertMigrationEvidence(
      requiredEnvironment('PRODUCTION_MIGRATION_EVIDENCE_JSON'),
      requiredEnvironment('PRODUCTION_MIGRATION_EVIDENCE_SHA256'),
      commit,
    )
    await verifyWorker()
    await verifyDatabase()
  }
  console.log(JSON.stringify({ ready: true, commit }))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    // Provider/driver errors may contain connection details. Never log them.
    console.error(JSON.stringify({ ready: false, issue: error instanceof PreflightError ? error.message : 'production_preflight_failed' }))
    process.exitCode = 1
  })
}
