import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

type Check = { name: string; passed: boolean }
type CacheRow = { expires_at: Date; id: string }

const object = 'response_cache_eviction_postgres_smoke'
const checks: Check[] = []
let failure: { code: string; stage: string } | undefined
let stage = 'preflight'

const databaseUrl = process.env.TEST_DATABASE_URL?.trim()
const databaseTarget = validateDatabaseTarget(databaseUrl)

if (!databaseTarget.ready) {
  report({
    blocker: { code: databaseTarget.code },
    database: databaseTarget.database,
    external_network_requests: 0,
    object,
    provider_requests: 0,
    ready: false,
    status: 'blocked',
  })
  process.exit(2)
}

process.env.DATABASE_URL = databaseUrl
process.env.HTTP_PROXY = ''
process.env.HTTPS_PROXY = ''
process.env.ALL_PROXY = ''

// Deliberately predate any legitimate cache row so this global eviction smoke
// cannot enumerate or delete unrelated data in a shared disposable database.
const cutoff = new Date('2000-01-01T00:00:00.000Z')
const { default: pg } = await import('pg')
// The schema uses `timestamp without time zone`; make the acceptance invariant
// to the machine timezone by interpreting PostgreSQL wall-clock values as UTC.
pg.types.setTypeParser(1114, value => new Date(`${value}Z`))
const sql = new pg.Client({ connectionString: databaseUrl })

try {
  await sql.connect()
  await sql.query(
    `SELECT id, user_id, cache_key_hash, response_json, expires_at
       FROM response_cache_entry LIMIT 0`,
  )
} catch {
  await sql.end().catch(() => undefined)
  report({
    blocker: { code: 'local_database_or_response_cache_migration_unavailable' },
    database: 'explicit_loopback_test_or_preview',
    external_network_requests: 0,
    object,
    provider_requests: 0,
    ready: false,
    status: 'blocked',
  })
  process.exit(2)
}

const fixture = {
  foreignUserId: randomUUID(),
  primaryUserId: randomUUID(),
  rows: {
    equalCutoff: randomUUID(),
    expiredNewest: randomUUID(),
    expiredOldest: randomUUID(),
    expiredTieA: randomUUID(),
    expiredTieB: randomUUID(),
    foreignExpired: randomUUID(),
    future: randomUUID(),
  },
}

try {
  stage = 'fixture_setup'
  await insertFixtures()
  check('uuid_scoped_fixtures_created', true)

  stage = 'real_persistence_import'
  const eviction = await import('#/lib/response-cache-eviction.server')
  const persistence = eviction.drizzleResponseCacheEvictionPersistence
  const tieIds = [fixture.rows.expiredTieA, fixture.rows.expiredTieB].sort()
  const expectedBatch = [fixture.rows.expiredOldest, ...tieIds]

  stage = 'deterministic_enumeration'
  assert.deepEqual(
    await persistence.listExpiredEntryIds({ cutoff, limit: 3 }),
    expectedBatch,
  )
  check('oldest_expiry_then_id_selection_is_deterministic', true)

  stage = 'read_only_preview'
  const beforePreview = await readFixtureRows()
  const preview = await eviction.previewExpiredResponseCacheEntries({
    batchLimit: 3,
    now: cutoff,
  })
  assert.deepEqual(preview, {
    batch_full: true,
    batch_limit: 3,
    expired_entries: 3,
    object: 'response_cache_eviction_preview',
  })
  assert.deepEqual(await readFixtureRows(), beforePreview)
  assertAggregateOnly(preview)
  check('real_persistence_preview_is_read_only_bounded_and_aggregate_only', true)

  stage = 'delete_recheck'
  const refreshedId = fixture.rows.expiredOldest
  const refreshedExpiry = new Date('2001-01-01T00:00:00.000Z')
  const receipt = await eviction.runResponseCacheEviction(
    { batchLimit: 3, now: cutoff },
    {
      persistence: {
        listExpiredEntryIds: input => persistence.listExpiredEntryIds(input),
        async deleteExpiredEntries(input) {
          assert.deepEqual(input.ids, expectedBatch)
          const refreshed = await sql.query(
            `UPDATE response_cache_entry SET expires_at = $1, updated_at = $1
              WHERE id = $2 RETURNING id`,
            [refreshedExpiry, refreshedId],
          )
          assert.equal(refreshed.rowCount, 1)
          const deleted = await persistence.deleteExpiredEntries(input)
          const retained = await sql.query(
            `SELECT id FROM response_cache_entry WHERE id = $1`,
            [refreshedId],
          )
          assert.equal(retained.rowCount, 1)
          return deleted
        },
      },
    },
  )
  assert.deepEqual(receipt, {
    batch_full: true,
    batch_limit: 3,
    expired_entries: 2,
    object: 'response_cache_eviction_receipt',
  })
  assertAggregateOnly(receipt)
  check('delete_rechecks_expiry_and_retains_refreshed_entry', true)

  stage = 'selected_row_deletion_results'
  const remaining = new Map((await readFixtureRows()).map(row => [row.id, row]))
  assert.equal(remaining.has(fixture.rows.expiredTieA), false)
  assert.equal(remaining.has(fixture.rows.expiredTieB), false)
  stage = 'refreshed_row_retention_result'
  const refreshedRow = remaining.get(refreshedId)
  assert.ok(refreshedRow)
  assert.ok(refreshedRow.expires_at.getTime() >= cutoff.getTime())
  check('only_still_expired_enumerated_rows_are_deleted', true)

  stage = 'batch_limit_retention_results'
  assert.ok(remaining.has(fixture.rows.expiredNewest))
  assert.ok(remaining.has(fixture.rows.foreignExpired))
  check('batch_limit_leaves_non_selected_expired_rows_untouched', true)

  stage = 'cutoff_boundary_retention_results'
  assert.ok(remaining.has(fixture.rows.equalCutoff))
  assert.ok(remaining.has(fixture.rows.future))
  check('equal_cutoff_and_future_rows_are_retained', true)
} catch (error) {
  failure = { code: safeErrorCode(error), stage }
  check('response_cache_eviction_acceptance_completed', false)
} finally {
  stage = 'fixture_cleanup'
  try {
    await sql.query('DELETE FROM response_cache_entry WHERE id = ANY($1::text[])', [
      rowIds(),
    ])
    await sql.query('DELETE FROM "user" WHERE id = ANY($1::text[])', [userIds()])

    const remaining = await sql.query<{ count: string }>(
      `SELECT
        (SELECT count(*) FROM response_cache_entry
          WHERE id = ANY($1::text[]) OR user_id = ANY($2::text[])
             OR cache_key_hash = ANY($3::text[]))
        + (SELECT count(*) FROM "user"
          WHERE id = ANY($2::text[]) OR email = ANY($4::text[])) AS count`,
      [rowIds(), userIds(), cacheKeyHashes(), userEmails()],
    )
    check('exact_fixture_cleanup_completed', Number(remaining.rows[0]?.count ?? -1) === 0)
  } catch (error) {
    failure ??= { code: safeErrorCode(error), stage }
    check('exact_fixture_cleanup_completed', false)
  }
  await sql.end().catch(() => undefined)
  await (globalThis as typeof globalThis & { pool?: { end: () => Promise<void> } }).pool?.end()
}

const failed = checks.filter(({ passed }) => !passed)
report({
  checks,
  database: 'explicit_loopback_test_or_preview',
  external_network_requests: 0,
  ...(failure ? { failure } : {}),
  object,
  provider_requests: 0,
  ready: failed.length === 0,
  summary: {
    failed_checks: failed.length,
    passed_checks: checks.length - failed.length,
    total_checks: checks.length,
  },
})
if (failed.length > 0) process.exitCode = 1

async function insertFixtures() {
  const createdAt = new Date('2026-01-01T00:00:00.000Z')
  await sql.query(
    `INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at)
     VALUES ($1,$2,$3,true,$4,$4),($5,$6,$7,true,$4,$4)`,
    [
      fixture.primaryUserId,
      'Response cache eviction smoke primary',
      userEmail(fixture.primaryUserId),
      createdAt,
      fixture.foreignUserId,
      'Response cache eviction smoke foreign',
      userEmail(fixture.foreignUserId),
    ],
  )

  await insertCacheRow(fixture.rows.expiredOldest, fixture.primaryUserId, '1999-01-01T00:00:00.000Z')
  await insertCacheRow(fixture.rows.expiredTieA, fixture.primaryUserId, '1999-02-01T00:00:00.000Z')
  await insertCacheRow(fixture.rows.expiredTieB, fixture.primaryUserId, '1999-02-01T00:00:00.000Z')
  await insertCacheRow(fixture.rows.expiredNewest, fixture.primaryUserId, '1999-03-01T00:00:00.000Z')
  await insertCacheRow(fixture.rows.equalCutoff, fixture.primaryUserId, cutoff)
  await insertCacheRow(fixture.rows.future, fixture.primaryUserId, '2001-02-01T00:00:00.000Z')
  await insertCacheRow(fixture.rows.foreignExpired, fixture.foreignUserId, '1999-04-01T00:00:00.000Z')
}

async function insertCacheRow(id: string, userId: string, expiresAt: Date | string) {
  await sql.query(
    `INSERT INTO response_cache_entry
      (id,user_id,cache_key_hash,prompt_cache_key,model,provider,response_json,
       hit_count,created_at,updated_at,expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,$8,$9)`,
    [
      id,
      userId,
      cacheKeyHash(id),
      `smoke:${id}`,
      'smoke/model',
      'smoke-provider',
      '{}',
      new Date('2026-01-01T00:00:00.000Z'),
      new Date(expiresAt),
    ],
  )
}

async function readFixtureRows() {
  const result = await sql.query<CacheRow>(
    `SELECT id,expires_at FROM response_cache_entry
      WHERE id = ANY($1::text[]) ORDER BY id`,
    [rowIds()],
  )
  return result.rows
}

function assertAggregateOnly(value: unknown) {
  const serialized = JSON.stringify(value)
  for (const identity of [...userIds(), ...rowIds(), ...cacheKeyHashes()]) {
    assert.equal(serialized.includes(identity), false)
  }
}

function check(name: string, passed: boolean) {
  checks.push({ name, passed })
}

function rowIds() {
  return Object.values(fixture.rows)
}

function userIds() {
  return [fixture.primaryUserId, fixture.foreignUserId]
}

function cacheKeyHash(id: string) {
  return `response-cache-eviction-smoke-${id}`
}

function cacheKeyHashes() {
  return rowIds().map(cacheKeyHash)
}

function userEmail(userId: string) {
  return `${userId}@example.invalid`
}

function userEmails() {
  return userIds().map(userEmail)
}

function safeErrorCode(error: unknown) {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = error.code
    if (typeof code === 'string' && /^[A-Z0-9_]{1,32}$/.test(code)) return code
  }
  return error instanceof assert.AssertionError ? 'assertion_failed' : 'operation_failed'
}

function validateDatabaseTarget(value: string | undefined):
  | { ready: true }
  | {
      code: 'test_database_url_missing' | 'test_database_url_not_explicit_loopback_test_or_preview'
      database: 'unconfigured' | 'unsafe'
      ready: false
    } {
  if (!value) {
    return { code: 'test_database_url_missing', database: 'unconfigured', ready: false }
  }

  try {
    const target = new URL(value)
    const databaseName = decodeURIComponent(target.pathname.replace(/^\/+/, ''))
    const isLoopback = ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)
    const isPostgres = target.protocol === 'postgres:' || target.protocol === 'postgresql:'
    const isDedicated = databaseName.length > 0 && /(test|preview)/i.test(databaseName)
    if (!isLoopback || !isPostgres || !isDedicated || target.search || target.hash) {
      return {
        code: 'test_database_url_not_explicit_loopback_test_or_preview',
        database: 'unsafe',
        ready: false,
      }
    }
  } catch {
    return {
      code: 'test_database_url_not_explicit_loopback_test_or_preview',
      database: 'unsafe',
      ready: false,
    }
  }

  return { ready: true }
}

function report(value: Record<string, unknown>) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`)
}
