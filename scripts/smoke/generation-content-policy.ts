import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'

import type { Database } from '#/db'
import { evaluateFusionPersistencePreflight } from './fusion-persistence-postgres-preflight'

// Only the explicit isolated target authorizes I/O. Never load local env files
// or pass DATABASE_URL to the shared preflight's fallback branch.
const rawDatabaseUrl = process.env.GENERATION_CONTENT_DATABASE_URL?.trim()
const preflight = evaluateFusionPersistencePreflight({
  FUSION_PERSISTENCE_DATABASE_URL: rawDatabaseUrl,
})
const unsafeDelimiter = rawDatabaseUrl !== undefined && /[?#]/.test(rawDatabaseUrl)
const object = 'generation_content_policy_smoke'
if (preflight.status === 'blocked' || unsafeDelimiter || process.env.NODE_ENV === 'production') {
  console.log(JSON.stringify({
    object,
    passed: false,
    failure_stage: 'preflight',
    blocker: unsafeDelimiter || process.env.NODE_ENV === 'production'
      ? 'unsafe_local_target'
      : preflight.status === 'blocked' ? preflight.blocker.code : 'unsafe_local_target',
    database_connections: 0,
    provider_requests: 0,
    stripe_requests: 0,
  }))
  process.exit(2)
}
if (process.argv.includes('--preflight')) {
  console.log(JSON.stringify({
    object, mode: 'preflight', ready: true, database_connections: 0,
    provider_requests: 0, stripe_requests: 0,
  }))
  process.exit(0)
}

type Stage = 'imports' | 'connect' | 'schema' | 'fixtures' | 'policy'
  | 'save_reload' | 'authorization' | 'expiry' | 'malformed_json'
  | 'snapshot_rejection' | 'usage_preserved' | 'cleanup' | 'close' | 'http_forbidden'
let stage: Stage = 'imports'
let failureStage: Stage | undefined
let blockedHttpRequests = 0
const assertions: Array<{ name: string; passed: boolean }> = []
const originalHttp = {
  fetch: globalThis.fetch, request: http.request, get: http.get,
  secureRequest: https.request, secureGet: https.get,
}
const originalWarn = console.warn
const environment = {
  GENERATION_CONTENT_RETENTION_ENABLED: process.env.GENERATION_CONTENT_RETENTION_ENABLED,
  GENERATION_CONTENT_RETENTION_DAYS: process.env.GENERATION_CONTENT_RETENTION_DAYS,
  SUB2API_MANAGED_ENABLED: process.env.SUB2API_MANAGED_ENABLED,
}
function forbidHttp(): never {
  blockedHttpRequests += 1
  throw new Error('http_forbidden')
}
globalThis.fetch = async () => forbidHttp()
http.request = forbidHttp
http.get = forbidHttp
https.request = forbidHttp
https.get = forbidHttp
syncBuiltinESMExports()
// Runtime warnings must not expose SQL, bind values, URLs, or private content.
console.warn = () => { failureStage ??= stage }
process.env.GENERATION_CONTENT_RETENTION_DAYS = '7'
process.env.SUB2API_MANAGED_ENABLED = 'false'

try {
  await runAcceptance(preflight.databaseUrl)
} catch {
  failureStage ??= stage
} finally {
  globalThis.fetch = originalHttp.fetch
  http.request = originalHttp.request
  http.get = originalHttp.get
  https.request = originalHttp.secureRequest
  https.get = originalHttp.secureGet
  syncBuiltinESMExports()
  console.warn = originalWarn
  for (const [key, value] of Object.entries(environment)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
}
if (blockedHttpRequests > 0) failureStage ??= 'http_forbidden'
const failed = assertions.filter(assertion => !assertion.passed).length
console.log(JSON.stringify({
  object,
  passed: failureStage === undefined,
  status: failureStage === undefined ? 'passed' : 'failed',
  ...(failureStage ? { failure_stage: failureStage } : {}),
  assertions,
  summary: { failed, passed: assertions.length - failed, total: assertions.length },
  provider_requests: 0,
  stripe_requests: 0,
  blocked_http_requests: blockedHttpRequests,
}, null, 2))
process.exitCode = failureStage ? 1 : 0

async function runAcceptance(databaseUrl: string) {
  const { default: pg } = await import('pg')
  const { drizzle } = await import('drizzle-orm/node-postgres')
  const schema = await import('#/db/schema')
  const options = {
    connectionString: databaseUrl,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
    lock_timeout: 3_000,
    query_timeout: 10_000,
    idle_in_transaction_session_timeout: 5_000,
    application_name: object,
  }
  const sql = new pg.Client(options)
  const reader = new pg.Client(options)
  const pool = new pg.Pool({ ...options, max: 1, idleTimeoutMillis: 1_000 })
  let contentWriteAttempts = 0
  const database = drizzle(pool, {
    schema,
    logger: {
      // Count attempted content writes without retaining SQL or parameters.
      logQuery(query) {
        if (/^\s*(?:insert into|update|delete from) "generation_content"(?=\s|\()/i.test(query)) {
          contentWriteAttempts += 1
        }
      },
    },
  })
  const readerDatabase = drizzle(reader, { schema })
  const globals = globalThis as typeof globalThis & {
    db?: Database
    pool?: InstanceType<typeof pg.Pool>
  }
  const connectionError = () => { failureStage ??= stage }
  sql.on('error', connectionError)
  reader.on('error', connectionError)
  pool.on('error', connectionError)
  const fixture = {
    userId: randomUUID(), otherUserId: randomUUID(), workspaceId: randomUUID(),
    apiKeyId: randomUUID(),
    generationIds: {
      globalDisabled: randomUUID(), disabled: randomUUID(), filtered: randomUUID(),
      invalidSampling: randomUUID(), sampled: samplingMissGenerationId(),
      saved: randomUUID(), expired: randomUUID(), malformed: randomUUID(), managed: randomUUID(),
      unsafeInput: randomUUID(), unsafeOutput: randomUUID(),
      cyclicInput: randomUUID(), cyclicOutput: randomUUID(),
      oversizedInput: randomUUID(), oversizedOutput: randomUUID(),
    },
  }
  const generationIds = Object.values(fixture.generationIds)
  const userIds = [fixture.userId, fixture.otherUserId]
  const input = { messages: [{ content: 'private smoke prompt', role: 'user' }] }
  const output = { completion: 'private smoke completion' }
  let sqlConnected = false
  let readerConnected = false
  let fixturesReadyToCommit = false

  try {
    // Refuse inherited runtime singletons before importing the real save/get
    // module. Its lazy DB proxy must use only this explicit bounded pool.
    assert.equal(globals.db, undefined)
    assert.equal(globals.pool, undefined)
    globals.db = database
    globals.pool = pool
    const runtime = await import('#/lib/generation-content.server')
    const { DEFAULT_GENERATION_CONTENT_SNAPSHOT_LIMITS: limits } =
      await import('#/lib/generation-content-snapshot')

    stage = 'connect'
    await sql.connect()
    sqlConnected = true
    const writerPid = await pool.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')

    stage = 'schema'
    await sql.query('SELECT generation_id,user_id,api_key_id,input_json,output_json,created_at,expires_at FROM generation_content LIMIT 0')
    await sql.query('SELECT id,user_id,native_instance_id,native_environment,native_origin FROM usage_event LIMIT 0')
    await sql.query('SELECT id,io_logging_api_key_ids,io_logging_sampling_rate_ppm,is_observability_io_logging_enabled FROM workspace LIMIT 0')

    stage = 'fixtures'
    await sql.query('BEGIN')
    // Synthetic UUID FK owners only: no auth account, password, or session.
    for (const userId of userIds) {
      await sql.query('INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at) VALUES ($1,$1,$2,false,now(),now())',
        [userId, `${userId}@example.invalid`])
    }
    await sql.query('INSERT INTO workspace (id,user_id,name,slug,created_by,is_observability_io_logging_enabled) VALUES ($1,$2,$1,$1,$2,false)',
      [fixture.workspaceId, fixture.userId])
    const key = await sql.query<{ openrouter_id: number }>(`INSERT INTO api_key
      (id,user_id,workspace_id,name,key_hash,key_prefix,key_last4)
      VALUES ($1,$2,$3,$1,$4,$1,$5) RETURNING openrouter_id`,
    [fixture.apiKeyId, fixture.userId, fixture.workspaceId, randomUUID(), fixture.apiKeyId.slice(-4)])
    const ioLoggingId = key.rows[0]?.openrouter_id
    assert.ok(Number.isSafeInteger(ioLoggingId))
    for (const id of generationIds) {
      await sql.query(`INSERT INTO usage_event (id,user_id,api_key_id,model,provider,status_code)
        VALUES ($1,$2,$3,'openai/gpt-4.1-mini','openai','200')`,
      [id, fixture.userId, fixture.apiKeyId])
    }
    await sql.query(`UPDATE usage_event SET native_instance_id=$2,native_environment='test',
      native_origin='http://127.0.0.1:8091',native_user_id=1,native_key_id=1,native_request_id=$1
      WHERE id=$1 AND user_id=$3`,
    [fixture.generationIds.managed, `sandbox-${randomUUID()}`, fixture.userId])
    // Cleanup also covers an uncertain COMMIT acknowledgement.
    fixturesReadyToCommit = true
    await sql.query('COMMIT')
    const initialUsage = await usageSnapshot()
    assert.equal(initialUsage.length, generationIds.length)

    stage = 'policy'
    process.env.GENERATION_CONTENT_RETENTION_ENABLED = 'false'
    await expectRejected('deployment_gate_blocks_content_retention', fixture.generationIds.globalDisabled, 'disabled')
    process.env.GENERATION_CONTENT_RETENTION_ENABLED = 'true'
    await expectRejected('workspace_disabled_blocks_content_retention', fixture.generationIds.disabled, 'workspace_disabled')
    await updatePolicy([ioLoggingId + 1], 1_000_000)
    await expectRejected('api_key_scope_blocks_unmatched_content', fixture.generationIds.filtered, 'api_key_filtered')
    await updatePolicy([ioLoggingId], 1_000_001)
    await expectRejected('invalid_sampling_policy_fails_closed', fixture.generationIds.invalidSampling, 'workspace_policy_unavailable')
    await updatePolicy(null, 1)
    await expectRejected('sampling_policy_blocks_excluded_content', fixture.generationIds.sampled, 'sampling_excluded')
    await updatePolicy([ioLoggingId], 1_000_000)

    stage = 'save_reload'
    const beforeSave = Date.now()
    const saved = await save(fixture.generationIds.saved)
    // Establish a fresh session only after the real runtime save committed.
    await reader.connect()
    readerConnected = true
    const readerPid = await reader.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    assert.notEqual(readerPid.rows[0].pid, writerPid.rows[0].pid)
    const content = await read(fixture.generationIds.saved)
    record('enabled_scoped_policy_persists_content', saved.saved === true &&
      content?.data.input?.messages?.[0]?.content === input.messages[0].content &&
      content.data.output?.completion === output.completion)
    assert.equal(content?.generation_id, fixture.generationIds.saved)
    assert.deepEqual(content?.data, { input, output })
    const expiry = Date.parse(content?.expires_at ?? '')
    const retentionMs = 7 * 24 * 60 * 60 * 1_000
    // setDate uses local calendar days; allow a DST transition.
    assert.ok(expiry >= beforeSave + retentionMs - 3_600_000)
    assert.ok(expiry <= Date.now() + retentionMs + 3_600_000)
    record('fresh_independent_connection_reloads_runtime_content_and_expiry', true)
    record('only_matching_generation_is_stored', (await contentRowCount()) === 1)

    stage = 'authorization'
    record('another_user_cannot_read_content',
      await read(fixture.generationIds.saved, fixture.otherUserId) === null)
    assert.equal((await save(fixture.generationIds.managed)).saved, true)
    record('legacy_ledger_cannot_read_managed_content',
      (await contentRowCount(fixture.generationIds.managed)) === 1 &&
      await read(fixture.generationIds.managed) === null)

    stage = 'expiry'
    assert.equal((await save(fixture.generationIds.expired)).saved, true)
    assert.ok(await read(fixture.generationIds.expired))
    await sql.query(`UPDATE generation_content SET expires_at=now()-interval '1 second'
      WHERE generation_id=$1 AND user_id=$2`, [fixture.generationIds.expired, fixture.userId])
    record('expired_content_is_inaccessible_without_deletion',
      await read(fixture.generationIds.expired) === null &&
      (await contentRowCount(fixture.generationIds.expired)) === 1)
    assert.deepEqual(await usageSnapshot(), initialUsage)
    record('expiry_preserves_usage_records', true)

    stage = 'malformed_json'
    assert.equal((await save(fixture.generationIds.malformed)).saved, true)
    await sql.query(`UPDATE generation_content SET input_json=$3,output_json=$4
      WHERE generation_id=$1 AND user_id=$2`,
    [fixture.generationIds.malformed, fixture.userId, '{invalid input', '{invalid output'])
    const malformed = await read(fixture.generationIds.malformed)
    assert.ok(malformed)
    assert.equal(malformed.generation_id, fixture.generationIds.malformed)
    assert.deepEqual(malformed.data, { input: null, output: null })
    record('malformed_stored_json_returns_safe_null_content', true)

    stage = 'snapshot_rejection'
    let accessorReads = 0
    const unsafe = Object.defineProperty({}, 'content', {
      enumerable: true,
      get() { accessorReads += 1; throw new Error('unsafe_snapshot_accessor') },
    })
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    const oversized = { content: 'x'.repeat(limits.maxStringLength + 1) }
    const rejectedCases = [
      { name: 'unsafe_snapshot_rejected_before_persistence', value: unsafe,
        inputId: fixture.generationIds.unsafeInput, outputId: fixture.generationIds.unsafeOutput },
      { name: 'cyclic_snapshot_rejected_before_persistence', value: cyclic,
        inputId: fixture.generationIds.cyclicInput, outputId: fixture.generationIds.cyclicOutput },
      { name: 'oversized_snapshot_rejected_before_persistence', value: oversized,
        inputId: fixture.generationIds.oversizedInput, outputId: fixture.generationIds.oversizedOutput },
    ]
    // Prove the observer sees successful writes before relying on its absence.
    assert.equal(contentWriteAttempts, 4)
    for (const test of rejectedCases) {
      const writesBefore: number = contentWriteAttempts
      for (const [generationId, snapshot] of [
        [test.inputId, { input: test.value, output }],
        [test.outputId, { input, output: test.value }],
      ] as const) {
        const result = await save(generationId, snapshot)
        assert.deepEqual(result, { saved: false, reason: 'snapshot_rejected' })
        assert.equal(await contentRowCount(generationId), 0)
        assert.equal(await read(generationId), null)
        // A rejected overwrite must preserve the existing stored snapshot too.
        assert.deepEqual(await save(fixture.generationIds.saved, snapshot), result)
        assert.deepEqual(await read(fixture.generationIds.saved), content)
      }
      assert.equal(contentWriteAttempts, writesBefore)
      record(test.name, true)
    }
    record('unsafe_snapshot_accessors_never_invoked', accessorReads === 0)

    stage = 'usage_preserved'
    assert.deepEqual(await usageSnapshot(), initialUsage)
    record('all_usage_records_unchanged_before_fixture_cleanup', true)
    assert.equal(blockedHttpRequests, 0)

    async function save(generationId: string, snapshot: { input: unknown; output: unknown } = { input, output }) {
      return runtime.saveGenerationContentIfEnabled({
        apiKeyId: fixture.apiKeyId, generationId, ...snapshot,
        userId: fixture.userId, workspaceId: fixture.workspaceId,
      })
    }

    async function read(generationId: string, userId = fixture.userId) {
      globals.db = readerDatabase
      try {
        return await runtime.getGenerationContentForUser({ generationId, userId })
      } finally {
        globals.db = database
      }
    }

    async function expectRejected(name: string, generationId: string, reason: string) {
      const result = await save(generationId)
      record(name, result.saved === false && result.reason === reason &&
        (await contentRowCount(generationId)) === 0)
    }

    async function updatePolicy(apiKeyIds: number[] | null, samplingRatePpm: number) {
      await sql.query(`UPDATE workspace SET io_logging_api_key_ids=$3,
        io_logging_sampling_rate_ppm=$4,is_observability_io_logging_enabled=true
        WHERE id=$1 AND user_id=$2`,
      [fixture.workspaceId, fixture.userId, apiKeyIds === null ? null : JSON.stringify(apiKeyIds), samplingRatePpm])
    }

    async function contentRowCount(generationId?: string) {
      const result = await sql.query<{ count: number }>(`SELECT count(*)::integer AS count
        FROM generation_content WHERE generation_id=ANY($1::text[]) AND user_id=$2`,
      [generationId ? [generationId] : generationIds, fixture.userId])
      return result.rows[0].count
    }

    async function usageSnapshot() {
      const result = await sql.query('SELECT * FROM usage_event WHERE id=ANY($1::text[]) AND user_id=$2 ORDER BY id',
        [generationIds, fixture.userId])
      return result.rows
    }
  } catch {
    failureStage ??= stage
  } finally {
    stage = 'cleanup'
    try {
      if (sqlConnected) {
        await sql.query('ROLLBACK')
        if (fixturesReadyToCommit) {
          await sql.query('BEGIN')
          await sql.query('DELETE FROM generation_content WHERE generation_id=ANY($1::text[]) AND user_id=$2', [generationIds, fixture.userId])
          await sql.query('DELETE FROM usage_event WHERE id=ANY($1::text[]) AND user_id=$2', [generationIds, fixture.userId])
          await sql.query('DELETE FROM api_key WHERE id=$1 AND user_id=$2', [fixture.apiKeyId, fixture.userId])
          await sql.query('DELETE FROM workspace WHERE id=$1 AND user_id=$2', [fixture.workspaceId, fixture.userId])
          await sql.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [userIds])
          await sql.query('COMMIT')
          const remaining = await (readerConnected ? reader : sql).query<{ count: number }>(`SELECT (
            (SELECT count(*) FROM generation_content WHERE generation_id=ANY($1::text[])) +
            (SELECT count(*) FROM usage_event WHERE id=ANY($1::text[])) +
            (SELECT count(*) FROM api_key WHERE id=$2) +
            (SELECT count(*) FROM workspace WHERE id=$3) +
            (SELECT count(*) FROM "user" WHERE id=ANY($4::text[]))
          )::integer AS count`, [generationIds, fixture.apiKeyId, fixture.workspaceId, userIds])
          record('fixture_rows_are_removed', remaining.rows[0].count === 0)
        }
      }
    } catch {
      failureStage = 'cleanup'
      await sql.query('ROLLBACK').catch(() => undefined)
    } finally {
      stage = 'close'
      const closed = await Promise.allSettled([sql.end(), reader.end(), pool.end()])
      if (closed.some(result => result.status === 'rejected')) failureStage ??= 'close'
      if (globals.db === database || globals.db === readerDatabase) delete globals.db
      if (globals.pool === pool) delete globals.pool
    }
  }
}

function record(name: string, passed: boolean) {
  assertions.push({ name, passed })
  if (!passed) throw new Error('acceptance_failed')
}

function samplingMissGenerationId(): string {
  let candidate = randomUUID()
  while (sampleHash(candidate) < 1) candidate = randomUUID()
  return candidate
}

function sampleHash(value: string) {
  let hash = 0
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) % 1_000_000
  }
  return hash
}
