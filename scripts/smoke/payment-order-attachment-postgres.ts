import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'

// Only builtins are imported before blocking HTTP, including transitive auth
// and Stripe dependencies of the real payment-order store.
const object = 'payment_order_attachment_postgres_smoke'
type Kind = 'checkout' | 'payment_intent'
type Stage = 'preflight' | 'globals' | 'imports' | 'connect' | 'schema'
  | 'fixtures' | 'accounting' | 'cleanup' | 'close' | 'http_forbidden'
  | `${Kind}_${'commit_reload' | 'replay' | 'conflict' | 'missing' | 'concurrent'}`
const checks: string[] = []
let stage: Stage = 'preflight'
let failureStage: Stage | undefined
let blockedHttpRequests = 0
let databaseConnections = 0
let cleanupVerified = false
let preflightReady = false
let blocker: 'missing_explicit_database_url' | 'unsafe_local_target' | 'production_environment' | undefined
const preflightOnly = process.argv.includes('--preflight')
const originalHttp = {
  fetch: globalThis.fetch, request: http.request, get: http.get,
  secureRequest: https.request, secureGet: https.get,
}
// Dependencies must not print connection strings, SQL parameters or auth
// configuration. The smoke emits only its own fixed structured report.
const originalConsole = {
  log: console.log, info: console.info, warn: console.warn,
  error: console.error, debug: console.debug,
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
console.log = console.info = console.warn = console.error = console.debug = () => undefined

try {
  await main()
} catch {
  // Never serialize caught errors: drivers and assertions can contain secrets.
  failureStage ??= stage
} finally {
  globalThis.fetch = originalHttp.fetch
  http.request = originalHttp.request
  http.get = originalHttp.get
  https.request = originalHttp.secureRequest
  https.get = originalHttp.secureGet
  syncBuiltinESMExports()
  Object.assign(console, originalConsole)
}
if (blockedHttpRequests > 0) failureStage ??= 'http_forbidden'
console.log(JSON.stringify({
  object,
  ...(preflightOnly ? { mode: 'preflight', ready: preflightReady && !failureStage } : {}),
  passed: failureStage === undefined,
  ...(failureStage ? { failure_stage: failureStage } : {}),
  ...(blocker ? { blocker } : {}),
  checks,
  database_connections: databaseConnections,
  provider_requests: 0,
  stripe_requests: 0,
  blocked_http_requests: blockedHttpRequests,
  ...(!preflightOnly && preflightReady ? { cleanup_verified: cleanupVerified } : {}),
}, null, 2))
process.exitCode = failureStage === 'preflight' ? 2 : failureStage ? 1 : 0

async function main() {
  const { evaluateFusionPersistencePreflight } = await import('./fusion-persistence-postgres-preflight')
  // No dotenv, ambient DATABASE_URL, FUSION target or application URL fallback.
  const rawDatabaseUrl = process.env.PAYMENT_ORDER_ATTACHMENT_DATABASE_URL
  const preflight = evaluateFusionPersistencePreflight({
    FUSION_PERSISTENCE_DATABASE_URL: rawDatabaseUrl,
  })
  // URL.search/hash omit empty delimiters, so inspect the raw input as well.
  if (process.env.NODE_ENV?.trim().toLowerCase() === 'production') {
    blocker = 'production_environment'
  } else if (rawDatabaseUrl !== undefined && /[?#]/.test(rawDatabaseUrl)) {
    blocker = 'unsafe_local_target'
  } else if (preflight.status === 'blocked') {
    blocker = preflight.blocker.code
  }
  if (blocker || preflight.status === 'blocked') {
    failureStage = 'preflight'
    return
  }
  preflightReady = true
  if (preflightOnly) return
  await runAcceptance(preflight.databaseUrl)
}

async function runAcceptance(databaseUrl: string) {
  stage = 'globals'
  // Refuse inherited runtime singletons before loading application modules.
  assert.equal(Reflect.get(globalThis, 'db'), undefined)
  assert.equal(Reflect.get(globalThis, 'pool'), undefined)
  const originalDb = Object.getOwnPropertyDescriptor(globalThis, 'db')
  const originalPool = Object.getOwnPropertyDescriptor(globalThis, 'pool')

  stage = 'imports'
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
  const globals = globalThis as typeof globalThis & {
    db?: ReturnType<typeof drizzle<typeof schema>>
    pool?: InstanceType<typeof pg.Pool>
  }
  const connectionError = () => { failureStage ??= stage }
  sql.on('error', connectionError)
  reader.on('error', connectionError)
  pool.on('error', connectionError)
  pool.on('connect', () => { databaseConnections += 1 })

  // user_id has no FK on billing_credit_order. Do not create auth users,
  // accounts, sessions, passwords, wallets or ledger entries for this smoke.
  const userId = randomUUID()
  const fixtures = [
    { kind: 'checkout' as const, sequential: randomUUID(), concurrent: randomUUID(), missing: randomUUID() },
    { kind: 'payment_intent' as const, sequential: randomUUID(), concurrent: randomUUID(), missing: randomUUID() },
  ]
  const orderIds = fixtures.flatMap(value => [value.sequential, value.concurrent])
  let sqlConnected = false
  let readerConnected = false
  let fixturesAttempted = false
  let fixturesCommitted = false
  let globalsInjected = false

  try {
    const database = drizzle(pool, { schema })
    // The real store uses #/db's lazy proxy, which resolves this bounded pool.
    globalsInjected = true
    globals.db = database
    globals.pool = pool
    const { attachOrderCheckout, attachOrderPaymentIntent } = await import('#/lib/payment-order.server')

    stage = 'connect'
    await sql.connect()
    sqlConnected = true
    databaseConnections += 1
    await reader.connect()
    readerConnected = true
    databaseConnections += 1
    // Hold three pool clients together to prove distinct writer sessions and
    // a separate autocommit reader; release all even if acquisition fails.
    const writers: Pick<InstanceType<typeof pg.Client>, 'query'>[] = []
    const releases: (() => void)[] = []
    try {
      for (let index = 0; index < 3; index += 1) {
        const client = await pool.connect()
        writers.push(client)
        releases.push(() => client.release())
      }
      const pids = await Promise.all([sql, reader, ...writers].map(async client => {
        const result = await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
        return result.rows[0].pid
      }))
      assert.equal(new Set(pids).size, 5)
    } finally {
      releases.forEach(release => release())
    }
    checks.push('independent_reader_and_three_bounded_writer_sessions')

    stage = 'schema'
    // Require existing schema only; no migration, DDL or build is performed.
    await sql.query('SELECT id,user_id,stripe_checkout_session_id,stripe_payment_intent_id,updated_at FROM billing_credit_order LIMIT 0')
    const initialAccounting = await accounting()
    assert.deepEqual(initialAccounting, { wallets: [], ledger: [] })

    stage = 'fixtures'
    fixturesAttempted = true
    await sql.query('BEGIN')
    for (const id of orderIds) {
      await sql.query(`INSERT INTO billing_credit_order
        (id,user_id,environment,authority,amount_micro_usd,charge_amount_cents,stripe_customer_id)
        VALUES ($1,$2,'test','wheelrouter',10000,1,$3)`,
      [id, userId, `cus_smoke_${userId}`])
    }
    // Cleanup also covers a COMMIT whose acknowledgment was lost.
    await sql.query('COMMIT')
    fixturesCommitted = true
    for (const id of orderIds) {
      const row = await reload(id)
      assert.equal(row.stripe_checkout_session_id, null)
      assert.equal(row.stripe_payment_intent_id, null)
    }
    await unchangedAccounting()
    checks.push('four_committed_null_orders_without_auth_or_accounting_fixtures')

    for (const fixture of fixtures) {
      const { kind } = fixture
      const attach = kind === 'checkout' ? attachOrderCheckout : attachOrderPaymentIntent
      const column = kind === 'checkout' ? 'stripe_checkout_session_id' : 'stripe_payment_intent_id'
      const reference = () => `${kind === 'checkout' ? 'cs_test' : 'pi'}_smoke_${randomUUID()}`
      const first = reference()

      stage = `${kind}_commit_reload`
      const before = await reload(fixture.sequential)
      assert.equal(await attach(fixture.sequential, first), undefined)
      const committed = await reload(fixture.sequential)
      assert.deepEqual(committed, { ...before, [column]: first, updated_at: committed.updated_at })
      assert.ok(committed.updated_at instanceof Date)
      await unchangedAccounting()
      checks.push(`${kind}_null_attachment_committed_and_reloaded`)

      stage = `${kind}_replay`
      assert.equal(await attach(fixture.sequential, first), undefined)
      const replayed = await reload(fixture.sequential)
      assert.deepEqual(replayed, { ...committed, updated_at: replayed.updated_at })
      await unchangedAccounting()
      checks.push(`${kind}_same_reference_replay_acknowledged`)

      stage = `${kind}_conflict`
      await assert.rejects(() => attach(fixture.sequential, reference()), isFixedConflict)
      assert.deepEqual(await reload(fixture.sequential), replayed)
      await unchangedAccounting()
      checks.push(`${kind}_conflicting_reference_rejected_without_mutation`)

      stage = `${kind}_missing`
      const beforeMissing = await snapshotOrders()
      assert.equal((await reader.query('SELECT id FROM billing_credit_order WHERE id=$1', [fixture.missing])).rowCount, 0)
      await assert.rejects(() => attach(fixture.missing, reference()), isFixedConflict)
      assert.equal((await reader.query('SELECT id FROM billing_credit_order WHERE id=$1', [fixture.missing])).rowCount, 0)
      assert.deepEqual(await snapshotOrders(), beforeMissing)
      await unchangedAccounting()
      checks.push(`${kind}_missing_order_rejected_without_mutation`)

      stage = `${kind}_concurrent`
      const beforeRace = await reload(fixture.concurrent)
      assert.equal(beforeRace[column], null)
      const references = [reference(), reference(), reference()]
      assert.equal(new Set(references).size, 3)
      const results = await Promise.allSettled(references.map(ref => attach(fixture.concurrent, ref)))
      const winners = results.flatMap((result, index) => result.status === 'fulfilled' ? [index] : [])
      assert.equal(winners.length, 1)
      assert.equal(results.filter(result => result.status === 'rejected').length, 2)
      for (const result of results) {
        if (result.status === 'rejected') assert.ok(isFixedConflict(result.reason))
        else assert.equal(result.value, undefined)
      }
      const winner = references[winners[0]]
      const persisted = await reload(fixture.concurrent)
      assert.deepEqual(persisted, { ...beforeRace, [column]: winner, updated_at: persisted.updated_at })
      assert.deepEqual(await reload(fixture.sequential), replayed)
      await unchangedAccounting()
      checks.push(`${kind}_three_distinct_references_one_winner_two_fixed_conflicts_persisted`)
    }

    stage = 'accounting'
    await unchangedAccounting()
    assert.equal(blockedHttpRequests, 0)
    checks.push('fixture_scoped_wallet_and_ledger_unchanged')

    async function unchangedAccounting() {
      assert.deepEqual(await accounting(), initialAccounting)
    }
  } catch {
    failureStage ??= stage
  } finally {
    stage = 'cleanup'
    try {
      if (sqlConnected && fixturesAttempted) {
        await sql.query('ROLLBACK')
        const deleted = await sql.query<{ id: string }>(`DELETE FROM billing_credit_order
          WHERE id=ANY($1::text[]) AND user_id=$2 RETURNING id`, [orderIds, userId])
        if (fixturesCommitted) {
          assert.deepEqual(deleted.rows.map(row => row.id).sort(), [...orderIds].sort())
        }
        assert.ok(readerConnected)
        const remaining = await reader.query(`SELECT id FROM billing_credit_order
          WHERE id=ANY($1::text[]) OR user_id=$2`, [orderIds, userId])
        assert.equal(remaining.rowCount, 0)
        // Do not erase unexpected financial changes to make cleanup pass.
        assert.deepEqual(await accounting(), { wallets: [], ledger: [] })
        cleanupVerified = true
        checks.push('exact_fixture_orders_cleaned_and_independently_verified_no_user_created')
      }
    } catch {
      failureStage = 'cleanup'
    } finally {
      stage = 'close'
      try {
        const closed = await Promise.allSettled([sql.end(), reader.end(), pool.end()])
        if (closed.some(result => result.status === 'rejected')) failureStage ??= 'close'
      } finally {
        if (globalsInjected) {
          if (originalDb) Object.defineProperty(globalThis, 'db', originalDb)
          else delete globals.db
          if (originalPool) Object.defineProperty(globalThis, 'pool', originalPool)
          else delete globals.pool
        }
      }
    }
  }

  // Reader remains in autocommit: each reload observes a fresh committed
  // snapshot on a connection never used by either attachment function.
  async function reload(id: string) {
    const result = await reader.query<Record<string, unknown>>('SELECT * FROM billing_credit_order WHERE id=$1 AND user_id=$2', [id, userId])
    assert.equal(result.rowCount, 1)
    return result.rows[0]
  }

  async function snapshotOrders() {
    const result = await reader.query<Record<string, unknown>>('SELECT * FROM billing_credit_order WHERE user_id=$1 ORDER BY id', [userId])
    return result.rows
  }

  async function accounting() {
    const wallets = await reader.query<Record<string, unknown>>('SELECT * FROM credit_wallet WHERE user_id=$1 ORDER BY id', [userId])
    const ledger = await reader.query<Record<string, unknown>>('SELECT * FROM credit_ledger WHERE user_id=$1 ORDER BY id', [userId])
    return { wallets: wallets.rows, ledger: ledger.rows }
  }
}

function isFixedConflict(error: unknown): boolean {
  return error instanceof Error && error.name === 'Error'
    && error.message === 'payment_order_attachment_conflict'
}
