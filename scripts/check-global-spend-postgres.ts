import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { Client } from 'pg'

// Opt-in stateful acceptance. Financial history stays in this disposable DB;
// the caller drops that exact DB after reviewing the evidence.
const connection = process.env.TEST_DATABASE_URL
if (!connection) throw new Error('TEST_DATABASE_URL required')
const targetUrl = new URL(connection)
if (!['postgres:', 'postgresql:'].includes(targetUrl.protocol) ||
    targetUrl.hostname !== '127.0.0.1' ||
    !/^\/agw_global_spend_[a-z0-9_]+_test$/.test(targetUrl.pathname) ||
    targetUrl.search) throw new Error('Dedicated loopback global-spend test database required')
process.env.DATABASE_URL = connection
const originalFetch = globalThis.fetch
let fetchCalls = 0
globalThis.fetch = async () => { fetchCalls++; throw new Error('HTTP requests are forbidden in this PostgreSQL-only acceptance') }

const { createManagedSpendBudget } = await import('../src/lib/managed-spend-budget.server')
const { ensureDefaultWorkspaceForUser } = await import('../src/lib/workspaces.server')
const budget = createManagedSpendBudget()
const sql = new Client({ connectionString: connection })
await sql.connect()
const runId = randomUUID()
const results: Array<{ name: string; passed: boolean; details?: unknown }> = []
const snapshots: Record<string, unknown> = {}
function check(name: string, passed: boolean, details?: unknown) {
  results.push({ name, passed, ...(details === undefined ? {} : { details }) })
  console.log(JSON.stringify(results.at(-1)))
  assert.equal(passed, true, name)
}
const target = { instanceId: 'sandbox-global-spend-' + runId, environment: 'test' as const, origin: 'http://127.0.0.1:8091', groupId: 1 }
const scopeId = 'global-spend-' + runId
const actors: Array<{ userId: string; keys: string[]; nativeUserId: number }> = []
async function createActors() {
  for (let i = 0; i < 5; i++) {
    const userId = 'global-spend-fixture-' + randomUUID()
    await sql.query('INSERT INTO "user"(id,name,email,email_verified,created_at,updated_at) VALUES($1,$1,$2,true,now(),now())', [userId, userId + '@example.invalid'])
    const workspace = await ensureDefaultWorkspaceForUser(userId)
    const keys: string[] = []
    for (let j = 0; j < 2; j++) {
      const keyId = randomUUID()
      await sql.query("INSERT INTO api_key(id,user_id,workspace_id,name,key_hash,key_prefix,key_last4) VALUES($1,$2,$3,$1,$4,'fixture','test')", [keyId, userId, workspace.id, createHash('sha256').update(randomUUID()).digest('hex')])
      keys.push(keyId)
    }
    actors.push({ userId, keys, nativeUserId: i + 1 })
  }
}
type ReservationInput = Parameters<typeof budget.reserve>[0]
function reservation(actor = actors[0], key = actor.keys[0], extra: Partial<ReservationInput> = {}): ReservationInput {
  return {
    scopeId, target, requestId: randomUUID(), generationId: randomUUID(), apiKeyId: key,
    userId: actor.userId, nativeUserId: actor.nativeUserId, nativeKeyId: actors.flatMap(a => a.keys).indexOf(key) + 1,
    modelId: 'openai/gpt-5.6-sol', priceEvidenceRef: 'local:global-spend-postgres-fixture',
    priceEvidenceSha256: 'a'.repeat(64), upperBoundUsd: '0.1100000000', ...extra,
  }
}
function ref(input: ReservationInput) { return { scopeId: input.scopeId, target: input.target, requestId: input.requestId } }
function receipt(input: ReservationInput, nativeReceiptId: number, actualCostUsd: string) {
  return { ...ref(input), nativeRequestId: 'client:' + input.requestId, nativeReceiptId, nativeUserId: input.nativeUserId, nativeKeyId: input.nativeKeyId, actualCostUsd }
}
async function dispatched(input: ReservationInput) {
  await budget.markDispatched(ref(input))
  await budget.bindNativeRequest({ ...ref(input), nativeRequestId: 'client:' + input.requestId })
}
async function reject(name: string, action: () => Promise<unknown>, code?: string) {
  let rejected: unknown
  try { await action() } catch (error) { rejected = error }
  check(name, rejected instanceof Error && (code === undefined || ('code' in rejected && rejected.code === code)), rejected instanceof Error ? { error: rejected.message } : undefined)
}
async function state(scope = scopeId, nativeTarget = target) {
  const scopeState = await budget.readScope({ scopeId: scope, target: nativeTarget })
  const rows = (await sql.query('SELECT * FROM managed_spend_reservation WHERE scope_id=$1 ORDER BY request_id', [scope])).rows
  return { scope: scopeState, rows }
}

try {
  await createActors()
  await budget.createScope({ scopeId, target, capUsd: '5.0000000000' })
  const seed = reservation(actors[0], actors[0].keys[0], { upperBoundUsd: '4.4500000000' })
  await budget.reserve(seed)
  await dispatched(seed)
  await budget.settleReceipt(receipt(seed, 1, '4.4500000000'))
  const inputs = actors.flatMap(actor => actor.keys.map(key => reservation(actor, key)))
  const raced = await Promise.allSettled(inputs.map(input => budget.reserve(input)))
  const winners = inputs.filter((_input, index) => raced[index].status === 'fulfilled')
  const losers = raced.filter((result): result is PromiseRejectedResult => result.status === 'rejected')
  const saturated = await state(); snapshots.saturated = saturated
  check('five_users_ten_keys_admit_only_five_remaining_holds', winners.length === 5 && losers.length === 5 && losers.every(r => r.reason?.code === 'managed_spend_budget_exceeded') && saturated.scope.heldUsd === '0.5500000000' && saturated.scope.spentUsd === '4.4500000000', { admitted: winners.length, rejected: losers.map(r => r.reason instanceof Error ? r.reason.message : 'unknown'), scope: saturated.scope })
  const replay = await Promise.all(Array.from({ length: 8 }, () => budget.reserve(winners[0])))
  const replayed = await state(); snapshots.replayed = replayed
  check('same_request_concurrent_replay_adds_no_hold', replay.every(r => !r.created) && replayed.rows.length === 6 && replayed.scope.heldUsd === saturated.scope.heldUsd)
  await reject('changed_request_owner_rejected', () => budget.reserve({ ...winners[0], userId: actors.find(a => a.userId !== winners[0].userId)!.userId }), 'managed_spend_reservation_conflict')
  await reject('scope_cannot_be_recreated_with_larger_cap', () => budget.createScope({ scopeId, target, capUsd: '6.0000000000' }), 'managed_spend_scope_conflict')
  await reject('same_native_target_cannot_reset_under_new_scope_id', () => budget.createScope({ scopeId: 'reset-' + runId, target, capUsd: '5.0000000000' }), 'managed_spend_scope_conflict')
  await reject('one_more_sub_micro_dollar_cannot_over_admit', () => budget.reserve(reservation(actors[4], actors[4].keys[1], { upperBoundUsd: '0.0000000001' })), 'managed_spend_budget_exceeded')

  const delayed = winners[0]
  await dispatched(delayed)
  await budget.markPending(ref(delayed))
  const pending = await state(); snapshots.pending = pending
  await reject('dispatched_pending_hold_cannot_release', () => budget.release(ref(delayed)), 'managed_spend_state_conflict')
  for (const [label, override] of [
    ['native_user', { nativeUserId: delayed.nativeUserId + 999 }],
    ['native_key', { nativeKeyId: delayed.nativeKeyId + 999 }],
    ['native_request', { nativeRequestId: 'client:wrong-receipt' }],
  ] as const) await reject('wrong_' + label + '_receipt_rejected', () => budget.settleReceipt({ ...receipt(delayed, 2, '0.0700000000'), ...override }), 'managed_spend_receipt_conflict')
  await reject('wrong_scope_target_rejected', () => budget.readScope({ scopeId, target: { ...target, groupId: 99 } }), 'managed_spend_target_mismatch')
  const rejectedUnchanged = await state()
  check('rejected_receipts_preserve_all_holds', rejectedUnchanged.scope.heldUsd === pending.scope.heldUsd && rejectedUnchanged.scope.spentUsd === pending.scope.spentUsd)
  const settlements = await Promise.all(Array.from({ length: 8 }, () => budget.settleReceipt(receipt(delayed, 2, '0.0700000000'))))
  const settled = await state(); snapshots.settled = settled
  check('late_receipt_concurrent_settlement_is_once', settlements.filter(r => r.changed).length === 1 && settled.scope.heldUsd === '0.4400000000' && settled.scope.spentUsd === '4.5200000000', { changes: settlements.filter(r => r.changed).length, scope: settled.scope })
  await reject('same_receipt_changed_amount_rejected', () => budget.settleReceipt(receipt(delayed, 2, '0.0800000000')), 'managed_spend_receipt_conflict')
  const another = winners[1]
  await dispatched(another)
  await budget.markPending(ref(another))
  await reject('same_receipt_cannot_settle_another_request', () => budget.settleReceipt(receipt(another, 2, '0.0700000000')), 'managed_spend_receipt_conflict')

  const beforeDelete = await state()
  await sql.query('DELETE FROM api_key WHERE id=$1', [another.apiKeyId])
  const afterDelete = await state(); snapshots.afterKeyDeletion = afterDelete
  check('key_deletion_retains_spend_and_pending_history', (await sql.query('SELECT id FROM api_key WHERE id=$1', [another.apiKeyId])).rowCount === 0 && afterDelete.rows.length === beforeDelete.rows.length && afterDelete.scope.heldUsd === beforeDelete.scope.heldUsd && afterDelete.scope.spentUsd === beforeDelete.scope.spentUsd && afterDelete.rows.some(row => row.request_id === another.requestId && row.api_key_id === another.apiKeyId))
  await budget.settleReceipt(receipt(another, 3, '0.0900000000'))
  const afterDeletedKeyReceipt = await state(); snapshots.afterDeletedKeyReceipt = afterDeletedKeyReceipt
  check('late_receipt_after_key_deletion_can_settle', afterDeletedKeyReceipt.scope.heldUsd === '0.3300000000' && afterDeletedKeyReceipt.scope.spentUsd === '4.6100000000')
  const unused = winners[2]
  await budget.release(ref(unused))
  const released = await state(); snapshots.released = released
  check('only_undispatched_hold_releases_capacity', released.scope.heldUsd === '0.2200000000' && released.scope.spentUsd === '4.6100000000')
  const releasedReplay = await budget.reserve(unused)
  check('released_request_replay_does_not_resurrect_hold', !releasedReplay.created && releasedReplay.reservation.state === 'released' && releasedReplay.scope.heldUsd === released.scope.heldUsd)
  await reject('released_request_cannot_be_dispatched', () => budget.markDispatched(ref(unused)), 'managed_spend_state_conflict')

  const preciseScope = 'precise-' + runId, preciseTarget = { ...target, groupId: 2 }
  await budget.createScope({ scopeId: preciseScope, target: preciseTarget, capUsd: '0.0000000009' })
  for (const [upperBoundUsd, actualCostUsd, nativeReceiptId] of [
    ['0.0000000002', '0.0000000001', 11], ['0.0000000003', '0.0000000002', 12],
  ] as const) {
    const input = reservation(actors[4], actors[4].keys[1], { scopeId: preciseScope, target: preciseTarget, upperBoundUsd })
    await budget.reserve(input); await dispatched(input); await budget.settleReceipt(receipt(input, nativeReceiptId, actualCostUsd))
  }
  const precise = await state(preciseScope, preciseTarget); snapshots.precise = precise
  check('decimal_receipts_keep_ten_places_without_rounding_away', precise.scope.heldUsd === '0.0000000000' && precise.scope.spentUsd === '0.0000000003')
  const admittedBeforeHalt = reservation(actors[4], actors[4].keys[1], { scopeId: preciseScope, target: preciseTarget, upperBoundUsd: '0.0000000001' })
  await budget.reserve(admittedBeforeHalt)
  const over = reservation(actors[4], actors[4].keys[1], { scopeId: preciseScope, target: preciseTarget, upperBoundUsd: '0.0000000005' })
  await budget.reserve(over); await dispatched(over)
  await budget.settleReceipt(receipt(over, 13, '0.0000000010'))
  const halted = await state(preciseScope, preciseTarget); snapshots.halted = halted
  check('cost_above_bound_records_actual_and_halts', halted.scope.status === 'halted' && halted.scope.spentUsd === '0.0000000013' && halted.scope.heldUsd === '0.0000000001')
  await reject('halted_scope_blocks_previously_reserved_dispatch', () => budget.markDispatched(ref(admittedBeforeHalt)), 'managed_spend_halted')
  await reject('halted_scope_blocks_new_admission', () => budget.reserve(reservation(actors[4], actors[4].keys[1], { scopeId: preciseScope, target: preciseTarget, upperBoundUsd: '0.0000000001' })), 'managed_spend_halted')
  check('no_http_or_inference_requests', fetchCalls === 0)
} catch (error) {
  results.push({ name: 'acceptance_completed', passed: false, details: error instanceof Error ? error.message : 'Unknown failure' })
  console.error(JSON.stringify(results.at(-1)))
} finally {
  const report = { database: targetUrl.pathname.slice(1), runId, layers: 'real PostgreSQL + managed spend module, no inference runtime', results, snapshots, summary: { passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length } }
  if (process.env.GLOBAL_SPEND_ACCEPTANCE_OUTPUT) await writeFile(process.env.GLOBAL_SPEND_ACCEPTANCE_OUTPUT, JSON.stringify(report, null, 2))
  console.log(JSON.stringify({ summary: report.summary }))
  await sql.end()
  globalThis.fetch = originalFetch
  process.exit(results.some(r => !r.passed) ? 1 : 0)
}
