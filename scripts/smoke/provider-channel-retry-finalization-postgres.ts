import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'

import { evaluateFusionPersistencePreflight } from './fusion-persistence-postgres-preflight'

// Run with an explicitly supplied isolated database; never load dotenv or use
// the application's DATABASE_URL, including when the smoke variable is blank.
const rawDatabaseUrl = process.env.PROVIDER_CHANNEL_RETRY_DATABASE_URL?.trim()
const preflight = evaluateFusionPersistencePreflight({
  FUSION_PERSISTENCE_DATABASE_URL: rawDatabaseUrl,
})
const unsafeDelimiter = rawDatabaseUrl !== undefined && /[?#]/.test(rawDatabaseUrl)
const object = 'provider_channel_retry_finalization_postgres_smoke'
if (preflight.status === 'blocked' || unsafeDelimiter) {
  console.log(JSON.stringify({
    object,
    passed: false,
    failure_stage: 'preflight',
    blocker: unsafeDelimiter ? 'unsafe_local_target'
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

type Stage = 'imports' | 'connect' | 'schema' | 'fixtures' | 'reserve'
  | 'commit_reload' | 'replay' | 'rollback_missing' | 'rollback_undispatched'
  | 'concurrent' | 'accounting' | 'cleanup' | 'close' | 'http_forbidden'
const checks: string[] = []
let stage: Stage = 'imports'
let failureStage: Stage | undefined
let blockedHttpRequests = 0

// These paths need PostgreSQL only. Block even accidental HTTP introduced by a
// future transitive dependency before importing the real stores.
const originalHttp = { fetch: globalThis.fetch, request: http.request, get: http.get,
  secureRequest: https.request, secureGet: https.get }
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
}
if (blockedHttpRequests > 0) failureStage ??= 'http_forbidden'
console.log(JSON.stringify({
  object,
  passed: failureStage === undefined,
  ...(failureStage ? { failure_stage: failureStage } : {}),
  checks,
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
  const pool = new pg.Pool({ ...options, max: 3, idleTimeoutMillis: 1_000 })
  const database = drizzle(pool, { schema })
  // The application's lazy db proxy uses this explicit, bounded pool. Refuse
  // an existing runtime singleton rather than inheriting a different target.
  const globals = globalThis as typeof globalThis & {
    db?: typeof database
    pool?: InstanceType<typeof pg.Pool>
  }
  assert.equal(globals.db, undefined)
  assert.equal(globals.pool, undefined)
  globals.db = database
  globals.pool = pool
  const connectionError = () => { failureStage ??= stage }
  sql.on('error', connectionError)
  reader.on('error', connectionError)
  pool.on('error', connectionError)

  const userId = randomUUID()
  const workspaceId = randomUUID()
  const keyId = randomUUID()
  const walletId = randomUUID()
  const modelId = randomUUID()
  const providerId = randomUUID()
  const now = new Date()
  const estimatedTokens = 37
  const fixture = () => ({
    requestId: randomUUID(), generationId: randomUUID(), attemptId: randomUUID(),
    channelId: randomUUID(), tokenReservationId: randomUUID(),
    providerRequestId: randomUUID(), attemptIndex: 0,
  })
  const committed = fixture()
  const missing = fixture()
  const undispatched = fixture()
  const concurrent = fixture()
  const fixtures = [committed, missing, undispatched, concurrent]
  type Fixture = ReturnType<typeof fixture>
  let sqlConnected = false
  let fixturesReadyToCommit = false

  try {
    const finalization = await import('#/lib/inference-billing/provider-channel-retry-finalization.server')
    const tokens = await import('#/lib/api-key-token-limit.server')
    const { InferenceBillingReplayConflictError } = await import('#/lib/inference-billing/non-streaming-persistence.server')
    const { buildManagedProviderChannelZeroCostReceipt } = await import('#/lib/inference-billing/provider-channel-retry-receipt')
    const { mayRetryManagedProviderChannel } = await import('#/lib/inference-billing/provider-channel-retry-policy')
    const finalize = finalization.finalizeManagedProviderChannelRetryableFailure

    stage = 'connect'
    await sql.connect()
    sqlConnected = true
    await reader.connect()
    const writerPid = await database.execute<{ pid: number }>(
      (await import('drizzle-orm')).sql`SELECT pg_backend_pid() AS pid`,
    )
    const readerPid = await reader.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    assert.notEqual(writerPid.rows[0].pid, readerPid.rows[0].pid)

    stage = 'schema'
    // Required columns must already exist; this smoke never applies migrations.
    await sql.query('SELECT provider_channel_id,price_snapshot FROM inference_billing_attempt LIMIT 0')
    await sql.query('SELECT platform_dispatch_risk FROM inference_billing_request LIMIT 0')
    await sql.query('SELECT admission_id,generation_id,dispatched_at FROM api_key_token_reservation LIMIT 0')
    await sql.query('SELECT reserved_tokens,settled_tokens FROM api_key_token_window LIMIT 0')
    await sql.query('SELECT balance_micro_usd,test_balance_micro_usd,legacy_balance_micro_usd FROM credit_wallet LIMIT 0')
    await sql.query('SELECT user_id,usage_event_id,amount_micro_usd FROM credit_ledger LIMIT 0')

    stage = 'fixtures'
    await sql.query('BEGIN')
    // Synthetic FK owner only: no account, password, session, or login setup.
    await sql.query('INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at) VALUES ($1,$1,$2,false,now(),now())', [userId, `${userId}@example.invalid`])
    await sql.query('INSERT INTO workspace (id,user_id,name,slug,created_by) VALUES ($1,$2,$1,$1,$2)', [workspaceId, userId])
    await sql.query(`INSERT INTO api_key
      (id,user_id,workspace_id,name,key_hash,key_prefix,key_last4,tokens_per_minute,requests_per_minute)
      VALUES ($1,$2,$3,$1,$4,$1,$5,1000,1000)`,
    [keyId, userId, workspaceId, randomUUID(), keyId.slice(-4)])
    await sql.query(`INSERT INTO credit_wallet
      (id,user_id,balance_micro_usd,test_balance_micro_usd,legacy_balance_micro_usd,auto_top_up_enabled)
      VALUES ($1,$2,123456,654321,789,false)`, [walletId, userId])
    const price = {
      schemaVersion: 1, id: randomUUID(), modelId, provider: providerId,
      upstreamPricing: { inputPerMillionUsd: 1, outputPerMillionUsd: 2 },
      platformChargePricing: { inputPerMillionUsd: 2, outputPerMillionUsd: 4 },
    }
    for (const value of fixtures) {
      await sql.query(`INSERT INTO inference_billing_request
        (id,generation_id,user_id,workspace_id,api_key_id,api_surface,
         authorized_platform_charge_micro_usd,platform_dispatch_risk)
        VALUES ($1,$2,$3,$4,$5,'chat',100,true)`,
      [value.requestId, value.generationId, userId, workspaceId, keyId])
      await sql.query(`INSERT INTO inference_billing_attempt
        (id,billing_request_id,attempt_index,model_id,provider,provider_channel_id,
         funding_kind,price_snapshot,state)
        VALUES ($1,$2,0,$3,$4,$5,'platform',$6,'dispatched')`,
      [value.attemptId, value.requestId, modelId, providerId, value.channelId, price])
    }
    // Include an uncertain COMMIT acknowledgement in the finally cleanup path.
    fixturesReadyToCommit = true
    await sql.query('COMMIT')
    const initialAccounting = await accounting()
    assert.equal(initialAccounting.wallets.length, 1)
    assert.deepEqual(initialAccounting.ledger, [])
    assert.deepEqual(initialAccounting.usage, [])

    stage = 'reserve'
    for (const value of [committed, undispatched, concurrent]) {
      const reservation = await tokens.reserveApiKeyTokens({
        apiKeyId: keyId, estimatedTokens, estimatedCostMicroUsd: 100,
        admissionId: value.requestId, generationId: value.generationId,
        includeByokUsageInLimits: true, isByok: false, modelId,
        now, requestId: value.tokenReservationId,
      })
      assert.equal(reservation.created, true)
      assert.equal(reservation.bypassed, false)
      assert.equal(reservation.state, 'reserved')
      if (value !== undispatched) {
        const dispatch = await tokens.markApiKeyTokenReservationDispatched({
          apiKeyId: keyId, requestId: value.tokenReservationId,
        })
        assert.equal(dispatch.changed, true)
      }
    }
    await assertWindow(3 * estimatedTokens)
    checks.push('real_store_reservations_and_dispatch_recorded')

    stage = 'commit_reload'
    const receipt = await finalize(committed)
    assert.deepEqual(await reloadReceipt(committed), receipt)
    await assertWindow(2 * estimatedTokens)
    await assertRequestsOpen()
    assert.deepEqual(await accounting(), initialAccounting)
    checks.push('committed_zero_cost_receipt_reloaded_on_independent_sql_connection')

    stage = 'replay'
    const beforeReplay = await snapshot()
    // The existing lifecycle contract rejects all finalized-attempt replays.
    // assert.rejects also proves no second receipt was returned.
    await assert.rejects(() => finalize(committed), InferenceBillingReplayConflictError)
    for (const replay of [
      { ...committed, channelId: randomUUID() },
      { ...committed, providerRequestId: randomUUID() },
      { ...committed, tokenReservationId: concurrent.tokenReservationId },
    ]) {
      await assert.rejects(() => finalize(replay), InferenceBillingReplayConflictError)
    }
    assert.deepEqual(await snapshot(), beforeReplay)
    assert.deepEqual(await reloadReceipt(committed), receipt)
    checks.push('identical_and_conflicting_replays_return_no_receipt_or_mutations')

    stage = 'rollback_missing'
    const beforeMissing = await snapshot()
    await assert.rejects(() => finalize(missing), finalization.ProviderChannelRetryFinalizationConflictError)
    assert.deepEqual(await snapshot(), beforeMissing)
    await assertAttemptOpen(missing)
    checks.push('missing_reservation_rolls_back_attempt_mutation')

    stage = 'rollback_undispatched'
    const beforeUndispatched = await snapshot()
    await assert.rejects(() => finalize(undispatched), tokens.ApiKeyTokenReservationConflictError)
    assert.deepEqual(await snapshot(), beforeUndispatched)
    await assertAttemptOpen(undispatched)
    // Making only the reservation eligible then succeeds, demonstrating that
    // the earlier rejection occurred after a valid attempt update rolled back.
    await tokens.markApiKeyTokenReservationDispatched({
      apiKeyId: keyId, requestId: undispatched.tokenReservationId,
    })
    const repairedReceipt = await finalize(undispatched)
    assert.deepEqual(await reloadReceipt(undispatched), repairedReceipt)
    await assertWindow(estimatedTokens)
    checks.push('undispatched_reservation_rolls_back_and_can_finalize_after_dispatch')

    stage = 'concurrent'
    const races = await Promise.allSettled([
      finalize(concurrent), finalize(concurrent), finalize(concurrent),
    ])
    const successes = races.filter(result => result.status === 'fulfilled')
    const conflicts = races.filter(result => result.status === 'rejected')
    assert.equal(successes.length, 1)
    assert.equal(conflicts.length, 2)
    for (const conflict of conflicts) {
      assert.ok(conflict.reason instanceof InferenceBillingReplayConflictError)
    }
    assert.deepEqual(await reloadReceipt(concurrent), successes[0].value)
    await assertWindow(0)
    const afterRace = await snapshot()
    await assert.rejects(() => finalize(concurrent), InferenceBillingReplayConflictError)
    assert.deepEqual(await snapshot(), afterRace)
    checks.push('concurrent_finalization_has_one_receipt_and_releases_tokens_once')

    stage = 'accounting'
    await assertRequestsOpen()
    assert.deepEqual(await accounting(), initialAccounting)
    assert.equal(blockedHttpRequests, 0)
    checks.push('requests_remain_open_without_wallet_ledger_or_usage_mutations')

    async function reloadReceipt(value: Fixture) {
      const result = await reader.query<{
        attempt_id: string; request_id: string; channel_id: string;
        attempt_state: string; upstream_cost_micro_usd: number;
        upstream_cost_evidence: string; provider_request_id: string;
        attempt_closed_at: Date; reservation_id: string; reservation_state: string;
        actual_tokens: number; dispatched_at: Date; reservation_closed_at: Date;
      }>(`SELECT a.id AS attempt_id,a.billing_request_id AS request_id,
          a.provider_channel_id AS channel_id,a.state AS attempt_state,
          a.upstream_cost_micro_usd,a.upstream_cost_evidence,a.provider_request_id,
          a.closed_at AS attempt_closed_at,r.id AS reservation_id,
          r.state AS reservation_state,r.actual_tokens,r.dispatched_at,
          r.closed_at AS reservation_closed_at
        FROM inference_billing_attempt a JOIN api_key_token_reservation r
          ON r.id=$2 AND r.admission_id=a.billing_request_id AND r.api_key_id=$3
        WHERE a.id=$1`, [value.attemptId, value.tokenReservationId, keyId])
      assert.equal(result.rowCount, 1)
      const row = result.rows[0]
      assert.equal(row.attempt_state, 'finalized')
      assert.equal(row.upstream_cost_micro_usd, 0)
      assert.equal(row.upstream_cost_evidence, 'provider_reported')
      assert.equal(row.provider_request_id, value.providerRequestId)
      assert.equal(row.reservation_state, 'settled')
      assert.equal(row.actual_tokens, 0)
      assert.ok(row.dispatched_at instanceof Date)
      assert.ok(row.attempt_closed_at instanceof Date)
      assert.ok(row.reservation_closed_at instanceof Date)
      const reloaded = buildManagedProviderChannelZeroCostReceipt({
        attemptId: row.attempt_id, channelId: row.channel_id,
        requestId: row.request_id, tokenReservationId: row.reservation_id,
        attemptFinalization: {
          attemptId: row.attempt_id, state: row.attempt_state,
          upstreamCostMicroUsd: row.upstream_cost_micro_usd,
        },
        tokenReservationFinalization: {
          requestId: row.reservation_id, state: row.reservation_state,
          actualTokens: row.actual_tokens,
        },
      })
      assert.ok(reloaded)
      assert.equal(mayRetryManagedProviderChannel({
        expectedIdentity: { requestId: value.requestId, attemptId: value.attemptId, channelId: value.channelId },
        previousAttemptReceipt: reloaded,
      }), true)
      return reloaded
    }

    async function assertWindow(reserved: number) {
      const result = await reader.query<{ reserved_tokens: number; settled_tokens: number }>(
        'SELECT reserved_tokens,settled_tokens FROM api_key_token_window WHERE api_key_id=$1', [keyId],
      )
      assert.deepEqual(result.rows, [{ reserved_tokens: reserved, settled_tokens: 0 }])
    }

    async function assertRequestsOpen() {
      const result = await reader.query(`SELECT state,settled_platform_charge_micro_usd,closed_at
        FROM inference_billing_request WHERE user_id=$1 ORDER BY id`, [userId])
      assert.deepEqual(result.rows, fixtures.map(() => ({
        state: 'open', settled_platform_charge_micro_usd: null, closed_at: null,
      })))
    }

    async function assertAttemptOpen(value: Fixture) {
      const result = await reader.query(`SELECT state,upstream_cost_micro_usd,
        upstream_cost_evidence,provider_request_id,closed_at
        FROM inference_billing_attempt WHERE id=$1`, [value.attemptId])
      assert.deepEqual(result.rows, [{ state: 'dispatched', upstream_cost_micro_usd: null,
        upstream_cost_evidence: 'unknown', provider_request_id: null, closed_at: null }])
    }

    async function accounting() {
      const wallets = await reader.query('SELECT * FROM credit_wallet WHERE user_id=$1 ORDER BY id', [userId])
      const ledger = await reader.query('SELECT * FROM credit_ledger WHERE user_id=$1 ORDER BY id', [userId])
      const usage = await reader.query('SELECT * FROM usage_event WHERE user_id=$1 ORDER BY id', [userId])
      return { wallets: wallets.rows, ledger: ledger.rows, usage: usage.rows }
    }

    async function snapshot() {
      const attempts = await reader.query('SELECT * FROM inference_billing_attempt WHERE id=ANY($1::text[]) ORDER BY id', [fixtures.map(value => value.attemptId)])
      const requests = await reader.query('SELECT * FROM inference_billing_request WHERE id=ANY($1::text[]) ORDER BY id', [fixtures.map(value => value.requestId)])
      const reservations = await reader.query('SELECT * FROM api_key_token_reservation WHERE api_key_id=$1 ORDER BY id', [keyId])
      const windows = await reader.query('SELECT * FROM api_key_token_window WHERE api_key_id=$1 ORDER BY window_started_at', [keyId])
      return { attempts: attempts.rows, requests: requests.rows,
        reservations: reservations.rows, windows: windows.rows, accounting: await accounting() }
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
          // Scope every deletion to this run's UUID ownership, never table-wide.
          await sql.query('DELETE FROM credit_ledger WHERE user_id=$1', [userId])
          await sql.query('DELETE FROM usage_event WHERE user_id=$1', [userId])
          for (const value of fixtures) {
            await sql.query('DELETE FROM inference_billing_attempt WHERE id=$1 AND billing_request_id=$2', [value.attemptId, value.requestId])
            await sql.query('DELETE FROM inference_billing_request WHERE id=$1 AND user_id=$2', [value.requestId, userId])
          }
          await sql.query('DELETE FROM api_key_token_reservation WHERE api_key_id=$1', [keyId])
          await sql.query('DELETE FROM api_key_token_window WHERE api_key_id=$1', [keyId])
          await sql.query('DELETE FROM api_key WHERE id=$1 AND user_id=$2', [keyId, userId])
          await sql.query('DELETE FROM credit_wallet WHERE id=$1 AND user_id=$2', [walletId, userId])
          await sql.query('DELETE FROM workspace WHERE id=$1 AND user_id=$2', [workspaceId, userId])
          await sql.query('DELETE FROM "user" WHERE id=$1', [userId])
          await sql.query('COMMIT')
          const remaining = await reader.query<{ count: number }>(`SELECT (
            (SELECT count(*) FROM "user" WHERE id=$1) +
            (SELECT count(*) FROM workspace WHERE id=$2) +
            (SELECT count(*) FROM api_key WHERE id=$3) +
            (SELECT count(*) FROM api_key_token_reservation WHERE api_key_id=$3) +
            (SELECT count(*) FROM api_key_token_window WHERE api_key_id=$3) +
            (SELECT count(*) FROM credit_wallet WHERE user_id=$1) +
            (SELECT count(*) FROM credit_ledger WHERE user_id=$1) +
            (SELECT count(*) FROM usage_event WHERE user_id=$1) +
            (SELECT count(*) FROM inference_billing_request WHERE id=ANY($4::text[])) +
            (SELECT count(*) FROM inference_billing_attempt WHERE id=ANY($5::text[]))
          )::integer AS count`, [userId, workspaceId, keyId,
            fixtures.map(value => value.requestId), fixtures.map(value => value.attemptId)])
          assert.equal(remaining.rows[0].count, 0)
          checks.push('own_uuid_fixtures_cleaned_and_verified_on_independent_connection')
        }
      }
    } catch {
      failureStage = 'cleanup'
      await sql.query('ROLLBACK').catch(() => undefined)
    } finally {
      stage = 'close'
      const closed = await Promise.allSettled([sql.end(), reader.end(), pool.end()])
      if (closed.some(result => result.status === 'rejected')) failureStage ??= 'close'
      if (globals.db === database) delete globals.db
      if (globals.pool === pool) delete globals.pool
    }
  }
}
