import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { eq } from 'drizzle-orm'
import { Client } from 'pg'

// Opt-in service-only acceptance. Use an independently created and migrated
// disposable DB; never select an application DB or contact a provider.
const connection = process.env.TEST_DATABASE_URL
if (!connection) throw new Error('TEST_DATABASE_URL required')
const databaseUrl = new URL(connection)
if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol) ||
    databaseUrl.hostname !== '127.0.0.1' || databaseUrl.port !== '55479' ||
    !/^\/agw_atomic_admission_[a-z0-9_]+_test$/.test(databaseUrl.pathname) || databaseUrl.search) {
  throw new Error('Dedicated loopback atomic-admission test database required')
}
process.env.DATABASE_URL = connection
const originalFetch = globalThis.fetch
let httpCalls = 0
globalThis.fetch = async () => { httpCalls++; throw new Error('HTTP is forbidden in service-only PostgreSQL acceptance') }

const { db } = await import('../src/db')
const { usageEvent } = await import('../src/db/schema')
const { createManagedSpendBudget } = await import('../src/lib/managed-spend-budget.server')
const { reserveApiKeyTokens, markApiKeyTokenReservationDispatched, settleApiKeyTokens } = await import('../src/lib/api-key-token-limit.server')
const { ensureDefaultWorkspaceForUser } = await import('../src/lib/workspaces.server')
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
const observer = new Client({ connectionString: connection })
await observer.connect()
const budget = createManagedSpendBudget()
const runId = randomUUID()
const now = new Date()
const results: Array<{ name: string; passed: boolean; details?: unknown }> = []
const snapshots: Record<string, unknown> = {}
let fixtures = 0
function check(name: string, passed: boolean, details?: unknown) {
  const result = { name, passed, ...(details === undefined ? {} : { details }) }
  results.push(result)
  console.log(JSON.stringify(result))
  assert.equal(passed, true, name)
}
async function fixture(tokensPerMinute = 1000) {
  fixtures++
  const userId = 'atomic-fixture-' + randomUUID(), apiKeyId = randomUUID()
  await observer.query('INSERT INTO "user"(id,name,email,email_verified,created_at,updated_at) VALUES($1,$1,$2,true,now(),now())', [userId, userId + '@example.invalid'])
  const workspace = await ensureDefaultWorkspaceForUser(userId)
  await observer.query("INSERT INTO api_key(id,user_id,workspace_id,name,key_hash,key_prefix,key_last4,tokens_per_minute,requests_per_minute) VALUES($1,$2,$3,$1,$4,'fixture','test',$5,100)", [apiKeyId, userId, workspace.id, createHash('sha256').update(randomUUID()).digest('hex'), tokensPerMinute])
  const target = { instanceId: 'atomic-service-' + runId, environment: 'test' as const, origin: 'http://127.0.0.1:8091', groupId: fixtures }
  const input = {
    scopeId: 'atomic-' + randomUUID(), target, requestId: randomUUID(), generationId: randomUUID(),
    apiKeyId, userId, nativeUserId: fixtures, nativeKeyId: fixtures,
    modelId: 'fixture/transaction-only', priceEvidenceRef: 'synthetic:transaction-test-not-provider-evidence',
    priceEvidenceSha256: 'b'.repeat(64), upperBoundUsd: '0.1000000000',
  }
  await budget.createScope({ scopeId: input.scopeId, target, capUsd: '5.0000000000' })
  return { input, workspaceId: workspace.id }
}
type Fixture = Awaited<ReturnType<typeof fixture>>
function ref(f: Fixture) { return { scopeId: f.input.scopeId, target: f.input.target, requestId: f.input.requestId } }
function tokenInput(f: Fixture) {
  return { apiKeyId: f.input.apiKeyId, requestId: f.input.requestId, admissionId: f.input.requestId,
    generationId: f.input.generationId, estimatedTokens: 100, estimatedCostMicroUsd: 100000,
    modelId: f.input.modelId, includeByokUsageInLimits: true, isByok: false, now }
}
function usageInput(f: Fixture) {
  return { id: f.input.generationId, userId: f.input.userId, apiKeyId: f.input.apiKeyId,
    workspaceId: f.workspaceId, model: f.input.modelId, provider: 'transaction-fixture',
    statusCode: '202', costMicroUsd: null, totalTokens: 0, streamed: true, streamAccountingState: 'pending' }
}
// Read through an independent connection without FOR UPDATE: uncommitted
// changes made through accidental global-db transactions must be observable.
async function state(f: Fixture) {
  const p = [f.input.scopeId, f.input.requestId, f.input.apiKeyId, f.input.generationId]
  return {
    scope: (await observer.query('SELECT held_usd,spent_usd,status FROM managed_spend_scope WHERE scope_id=$1', [p[0]])).rows,
    global: (await observer.query('SELECT state,dispatched_at,closed_at,actual_cost_usd,native_request_id,native_receipt_id FROM managed_spend_reservation WHERE scope_id=$1 AND request_id=$2', p.slice(0, 2))).rows,
    token: (await observer.query('SELECT state,reserved_tokens,actual_tokens,dispatched_at,closed_at FROM api_key_token_reservation WHERE id=$1', [p[1]])).rows,
    window: (await observer.query('SELECT reserved_tokens,settled_tokens FROM api_key_token_window WHERE api_key_id=$1 ORDER BY window_started_at', [p[2]])).rows,
    usage: (await observer.query('SELECT id,status_code,cost_micro_usd,total_tokens,stream_accounting_state FROM usage_event WHERE id=$1', [p[3]])).rows,
  }
}
async function sameState(name: string, f: Fixture, expected: Awaited<ReturnType<typeof state>>) {
  const actual = await state(f)
  snapshots[name] = actual
  check(name, JSON.stringify(actual) === JSON.stringify(expected), actual)
}
async function reserve(tx: Transaction, f: Fixture) {
  await createManagedSpendBudget(tx).reserve(f.input)
  await reserveApiKeyTokens(tokenInput(f), tx)
  await tx.insert(usageEvent).values(usageInput(f))
}
async function dispatch(tx: Transaction, f: Fixture) {
  const scoped = createManagedSpendBudget(tx)
  await scoped.markDispatched(ref(f))
  await markApiKeyTokenReservationDispatched({ apiKeyId: f.input.apiKeyId, requestId: f.input.requestId }, tx)
  await scoped.bindNativeRequest({ ...ref(f), nativeRequestId: 'client:' + f.input.requestId })
}
async function settle(tx: Transaction, f: Fixture) {
  await createManagedSpendBudget(tx).settleReceipt({ ...ref(f), nativeRequestId: 'client:' + f.input.requestId,
    nativeReceiptId: 1, nativeUserId: f.input.nativeUserId, nativeKeyId: f.input.nativeKeyId, actualCostUsd: '0.0700000000' })
  await settleApiKeyTokens({ requestId: f.input.requestId, actualTokens: 37 }, tx)
}
async function updateUsage(tx: Transaction, f: Fixture) {
  await tx.update(usageEvent).set({ statusCode: '200', costMicroUsd: 70000, totalTokens: 37, streamAccountingState: 'finalized' }).where(eq(usageEvent.id, f.input.generationId))
}
function hasCode(error: unknown, code: string): boolean {
  if (!error || typeof error !== 'object') return false
  if ('code' in error && error.code === code) return true
  return 'cause' in error && hasCode(error.cause, code)
}
async function rejects(name: string, action: () => Promise<unknown>, code: string) {
  let caught: unknown
  try { await action() } catch (error) { caught = error }
  check(name, hasCode(caught, code), caught instanceof Error ? { name: caught.name, code } : undefined)
}
class ForcedRollback extends Error { readonly code = 'forced_outer_rollback' }

try {
  const committed = await fixture(), initial = await state(committed)
  await db.transaction(async tx => {
    await reserve(tx, committed)
    await sameState('reservation_uncommitted_is_invisible_to_other_connection', committed, initial)
  })
  const committedState = await state(committed); snapshots.reservation_commit = committedState
  check('reservation_global_token_usage_commit_together', committedState.scope[0].held_usd === '0.1000000000' && committedState.global.length === 1 && committedState.token.length === 1 && committedState.usage.length === 1 && committedState.window[0].reserved_tokens === 100)

  const rolledBack = await fixture(), rollbackInitial = await state(rolledBack)
  await rejects('forced_outer_admission_error_propagates', () => db.transaction(async tx => {
    await reserve(tx, rolledBack)
    throw new ForcedRollback()
  }), 'forced_outer_rollback')
  await sameState('reservation_outer_rollback_removes_global_token_window_usage', rolledBack, rollbackInitial)

  const denied = await fixture(50), deniedInitial = await state(denied)
  await rejects('token_admission_failure_is_expected_token_limit', () => db.transaction(async tx => reserve(tx, denied)), 'token_rate_limit_exceeded')
  await sameState('token_denial_leaves_no_global_hold_or_any_partial_rows', denied, deniedInitial)

  const beforeDispatch = await state(committed)
  await rejects('forced_outer_dispatch_error_propagates', () => db.transaction(async tx => {
    await dispatch(tx, committed)
    await sameState('dispatch_uncommitted_is_invisible_to_other_connection', committed, beforeDispatch)
    throw new ForcedRollback()
  }), 'forced_outer_rollback')
  await sameState('global_and_token_dispatch_markers_rollback_together', committed, beforeDispatch)
  await db.transaction(tx => dispatch(tx, committed))
  const dispatchedState = await state(committed); snapshots.dispatch_commit = dispatchedState
  check('global_and_token_dispatch_markers_commit_together', dispatchedState.global[0].state === 'dispatched' && dispatchedState.global[0].dispatched_at !== null && dispatchedState.token[0].dispatched_at !== null && dispatchedState.global[0].native_request_id === 'client:' + committed.input.requestId)

  const revoked = await fixture()
  await db.transaction(tx => reserve(tx, revoked))
  await observer.query('UPDATE api_key SET revoked_at=now() WHERE id=$1', [revoked.input.apiKeyId])
  const beforeRevokedDispatch = await state(revoked)
  await rejects('revoked_token_dispatch_rejects_after_global_marker', () => db.transaction(tx => dispatch(tx, revoked)), 'api_key_no_longer_authorized')
  await sameState('token_dispatch_denial_rolls_back_global_marker', revoked, beforeRevokedDispatch)

  const beforeSettlement = await state(committed)
  await rejects('forced_outer_settlement_error_propagates', () => db.transaction(async tx => {
    await settle(tx, committed)
    await updateUsage(tx, committed)
    await sameState('settlement_uncommitted_is_invisible_to_other_connection', committed, beforeSettlement)
    throw new ForcedRollback()
  }), 'forced_outer_rollback')
  await sameState('receipt_token_usage_settlement_rollback_together', committed, beforeSettlement)

  await rejects('usage_primary_key_failure_is_real_postgres_23505', () => db.transaction(async tx => {
    await settle(tx, committed)
    await tx.insert(usageEvent).values(usageInput(committed))
  }), '23505')
  await sameState('usage_database_error_rolls_back_receipt_and_token_settlement', committed, beforeSettlement)

  await db.transaction(async tx => { await settle(tx, committed); await updateUsage(tx, committed) })
  const settledState = await state(committed); snapshots.settlement_commit = settledState
  check('receipt_token_usage_settlement_commit_together', settledState.scope[0].held_usd === '0.0000000000' && settledState.scope[0].spent_usd === '0.0700000000' && settledState.global[0].state === 'settled' && settledState.global[0].actual_cost_usd === '0.0700000000' && settledState.token[0].state === 'settled' && settledState.token[0].actual_tokens === 37 && settledState.window[0].reserved_tokens === 0 && settledState.window[0].settled_tokens === 37 && settledState.usage[0].cost_micro_usd === 70000 && settledState.usage[0].total_tokens === 37 && settledState.usage[0].status_code === '200')
  await db.transaction(async tx => { await settle(tx, committed); await updateUsage(tx, committed) })
  await sameState('settlement_retry_does_not_add_spend_tokens_or_usage', committed, settledState)
  check('no_wallet_ledger_mutation', Number((await observer.query('SELECT count(*) AS n FROM credit_ledger')).rows[0].n) === 0)
  check('no_http_native_or_model_requests', httpCalls === 0)
} catch (error) {
  results.push({ name: 'acceptance_completed', passed: false, details: error instanceof Error ? error.message : 'Unknown failure' })
} finally {
  const report = { database: databaseUrl.pathname.slice(1), runId, checkedAt: new Date().toISOString(),
    scope: 'Real PostgreSQL service transaction composition only; synthetic price/receipt inputs, runtime cap not enabled',
    results, snapshots, httpCalls, summary: { passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length } }
  if (process.env.ATOMIC_ADMISSION_ACCEPTANCE_OUTPUT) await writeFile(process.env.ATOMIC_ADMISSION_ACCEPTANCE_OUTPUT, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report.summary))
  await observer.end()
  globalThis.fetch = originalFetch
  process.exit(report.summary.failed ? 1 : 0)
}
