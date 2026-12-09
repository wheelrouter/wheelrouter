import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSupplierAttemptAdmission } from './supplier-attempt-admission.mjs'

const manifest = { scopeId: 'intent-scope', deploymentId: 'synthetic-intents', environment: 'test', capMicroUsd: '550000',
  policyEvidenceRef: 'synthetic-only', policyEvidenceSha256: 'a'.repeat(64), intentRequired: true,
  quotes: ['fixture-a', 'fixture-b'].map(modelId => ({ supplierOrigin: 'https://supplier.test', credentialSha256: 'b'.repeat(64), modelId, upperBoundMicroUsd: '110000' })) }
const id = '12345678-1234-4234-8234-123456789012'
const intentId = '22345678-1234-4234-8234-123456789012'
const input = { attemptId: id, intentId, supplierOrigin: 'https://supplier.test', path: '/v1/chat/completions', bodySha256: 'c'.repeat(64), modelId: 'fixture-a', credentialSha256: 'b'.repeat(64) }
const defer = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
// Transaction double: rows are committed only on COMMIT; scope FOR UPDATE
// serializes separate clients. Real trigger/FK semantics require independent PG QA.
function database({ legacy = false, onQuery, commitError = false } = {}) {
  const queries = [], releases = []
  let scope, intents = new Map(), attempts = new Map(), tail = Promise.resolve()
  let adapter
  const pool = { async connect() {
    let unlock, state
    return {
      async query(sql, values = []) {
        queries.push({ sql, values })
        await onQuery?.(sql, values)
        if (sql.startsWith('SELECT * FROM supplier_attempt_scope') && sql.includes('FOR UPDATE')) {
          const prior = tail, next = defer(); tail = next.promise; await prior; unlock = next.resolve
          state = { scope: { ...scope }, intents: structuredClone(intents), attempts: structuredClone(attempts) }
          return { rows: [state.scope] }
        }
        if (sql === 'COMMIT') {
          if (state) { scope = state.scope; intents = state.intents; attempts = state.attempts }
          unlock?.(); unlock = undefined
          if (typeof commitError === 'function' ? commitError() : commitError) throw new Error('Commit ack lost')
          return { rows: [] }
        }
        if (sql === 'ROLLBACK') { unlock?.(); unlock = undefined; return { rows: [] } }
        if (sql.startsWith('SELECT * FROM supplier_dispatch_intent')) {
          return { rows: [...state.intents.values()].filter(row => row.intent_id === values[0] || (values.length > 1 && row.issuer_id === values[1] && (row.request_id === values[2] || row.generation_id === values[3]))) }
        }
        if (sql.startsWith('INSERT INTO supplier_dispatch_intent')) {
          const columns = sql.match(/\(([^)]+)\)/)[1].split(',').map(x => x.trim())
          const row = Object.fromEntries(columns.map((column, index) => [column, values[index]]))
          row.state = 'OPEN'; row.sealed_claim_count = null; row.sealed_at = null
          state.intents.set(row.intent_id, row); return { rowCount: 1, rows: [row] }
        }
        if (sql.startsWith('SELECT count(*)')) return { rows: [{ count: String([...state.attempts.values()].filter(row => row.intent_id === values[1]).length) }] }
        if (sql.startsWith('UPDATE supplier_dispatch_intent')) {
          const row = state.intents.get(values[0]); row.state = 'SEALED'; row.sealed_claim_count = values[2]; row.sealed_at = new Date('2026-10-25T00:00:00Z')
          return { rowCount: 1, rows: [row] }
        }
        if (sql.startsWith('SELECT * FROM supplier_attempt_reservation')) return { rows: state.attempts.has(values[0]) ? [state.attempts.get(values[0])] : [] }
        if (sql.startsWith('INSERT INTO supplier_attempt_reservation')) {
          const columns = sql.match(/\(([^)]+)\)/)[1].split(',').map(x => x.trim())
          const row = Object.fromEntries(columns.map((column, index) => [column, values[index]]))
          state.attempts.set(row.attempt_id, row); return { rowCount: 1, rows: [{ attempt_id: row.attempt_id }] }
        }
        if (sql.startsWith('UPDATE supplier_attempt_scope')) { state.scope.reserved_micro_usd = String(BigInt(state.scope.reserved_micro_usd) + BigInt(values[0])); return { rowCount: 1, rows: [state.scope] } }
        return { rows: [], rowCount: 1 }
      },
      release(error) { unlock?.(); releases.push(error) },
    }
  } }
  const config = legacy ? Object.fromEntries(Object.entries(manifest).filter(([key]) => key !== 'intentRequired')) : manifest
  adapter = createSupplierAttemptAdmission({ pool, manifest: config })
  scope = { scope_id: config.scopeId, deployment_id: config.deploymentId, environment: config.environment,
    cap_micro_usd: config.capMicroUsd, reserved_micro_usd: '0', status: 'active', policy_evidence_ref: config.policyEvidenceRef,
    policy_evidence_sha256: config.policyEvidenceSha256, manifest_sha256: adapter.manifestSha256,
    protocol_version: legacy ? 1 : 2, intent_required: !legacy }
  const intent = { intentId, issuerId: 'synthetic-intents:test', requestId: 'wr-request', generationId: 'wr-generation',
    userId: 'user-1', workspaceId: null, apiKeyId: 'key-1', nativeInstanceId: 'native-pinned', nativeEnvironment: 'test',
    nativeUserId: '1', nativeKeyId: '2', bodySha256: input.bodySha256, modelId: input.modelId, policySha256: adapter.manifestSha256 }
  return { adapter, intent, pool, queries, releases, snapshot: () => ({ scope, intents, attempts }) }
}
test('explicit protected manifest changes policy hash and pins a stable issuer', () => {
  const protectedDb = database(), legacy = database({ legacy: true })
  assert.notEqual(protectedDb.adapter.manifestSha256, legacy.adapter.manifestSha256)
  assert.equal(protectedDb.adapter.intentIssuerId, protectedDb.intent.issuerId)
})
test('provision and exact worker replay preserve a single durable intent', async () => {
  const db = database()
  assert.equal((await db.adapter.provisionIntent(db.intent)).created, true)
  assert.equal((await db.adapter.provisionIntent(db.intent)).created, false)
  await assert.rejects(db.adapter.provisionIntent({ ...db.intent, userId: 'other-user' }), { code: 'supplier_attempt_intent_conflict' })
  await assert.rejects(db.adapter.provisionIntent({ ...db.intent, intentId: id }), { code: 'supplier_attempt_intent_conflict' })
  assert.equal(db.snapshot().intents.size, 1)
})
test('protected dispatch requires intent before connecting and rejects missing intent', async () => {
  const db = database()
  await assert.rejects(db.adapter.admitDispatch({ ...input, intentId: undefined }), { code: 'supplier_attempt_intent_required' })
  assert.equal(db.queries.length, 0)
  await assert.rejects(db.adapter.admitDispatch(input), { code: 'supplier_attempt_intent_missing' })
})
test('OPEN intent authorizes one fresh claim, replay is nonfresh, seal counts committed claims', async () => {
  const db = database(); await db.adapter.provisionIntent(db.intent)
  assert.equal((await db.adapter.admitDispatch(input)).fresh, true)
  assert.equal((await db.adapter.admitDispatch(input)).fresh, false)
  const proof = await db.adapter.sealIntent({ intentId })
  assert.equal(proof.state, 'SEALED'); assert.equal(proof.sealedClaimCount, '1'); assert.equal(proof.zeroDispatch, false)
  assert.deepEqual(await db.adapter.readIntentProof({ intentId }), proof)
  assert.equal((await db.adapter.admitDispatch(input)).fresh, false)
  assert.deepEqual(await db.adapter.sealIntent({ intentId }), proof)
  await assert.rejects(db.adapter.admitDispatch({ ...input, attemptId: '32345678-1234-4234-8234-123456789012' }), { code: 'supplier_attempt_intent_sealed' })
})
test('seal zero blocks all late claims and OPEN is never a zero proof', async () => {
  const db = database(); await db.adapter.provisionIntent(db.intent)
  assert.equal((await db.adapter.readIntentProof({ intentId })).zeroDispatch, false)
  const proof = await db.adapter.sealIntent({ intentId }); assert.equal(proof.zeroDispatch, true); assert.equal(proof.sealedClaimCount, '0')
  await assert.rejects(db.adapter.admitDispatch(input), { code: 'supplier_attempt_intent_sealed' })
  assert.equal(db.snapshot().scope.reserved_micro_usd, '0')
})
test('legacy scopes cannot provision, seal, or read zero proof', async () => {
  const db = database({ legacy: true })
  for (const work of [() => db.adapter.provisionIntent(db.intent), () => db.adapter.sealIntent({ intentId }), () => db.adapter.readIntentProof({ intentId })]) {
    await assert.rejects(work(), { code: 'supplier_attempt_intent_protocol_required' })
  }
  assert.equal(db.queries.length, 0)
})
test('wrong issuer, model, body or policy cannot borrow an intent', async () => {
  const db = database()
  for (const patch of [{ issuerId: 'rotated-key-id' }, { policySha256: 'd'.repeat(64) }, { nativeEnvironment: 'live' }]) {
    await assert.rejects(db.adapter.provisionIntent({ ...db.intent, ...patch }), { code: 'supplier_attempt_intent_invalid' })
  }
  await db.adapter.provisionIntent(db.intent)
  for (const patch of [{ bodySha256: 'd'.repeat(64) }, { modelId: 'fixture-b' }]) {
    await assert.rejects(db.adapter.admitDispatch({ ...input, ...patch }), { code: 'supplier_attempt_intent_conflict' })
  }
})
test('claim-vs-seal serializes scope then intent and cannot certify zero after committed claim', async () => {
  const entered = defer(), release = defer(); let pause = true
  const db = database({ onQuery: async sql => { if (pause && sql.startsWith('INSERT INTO supplier_attempt_reservation')) { pause = false; entered.resolve(); await release.promise } } })
  await db.adapter.provisionIntent(db.intent)
  const claim = db.adapter.admitDispatch(input); await entered.promise
  const seal = db.adapter.sealIntent({ intentId }); release.resolve()
  assert.equal((await claim).fresh, true); assert.equal((await seal).sealedClaimCount, '1')
})
test('seal-vs-claim serializes and rejects the delayed claim without a hold', async () => {
  const entered = defer(), release = defer(); let pause = true
  const db = database({ onQuery: async sql => { if (pause && sql.startsWith('UPDATE supplier_dispatch_intent')) { pause = false; entered.resolve(); await release.promise } } })
  await db.adapter.provisionIntent(db.intent)
  const seal = db.adapter.sealIntent({ intentId }); await entered.promise
  const claim = db.adapter.admitDispatch(input); release.resolve()
  assert.equal((await seal).zeroDispatch, true)
  await assert.rejects(claim, { code: 'supplier_attempt_intent_sealed' })
  assert.equal(db.snapshot().attempts.size, 0)
})
test('COMMIT uncertainty never returns provision or seal proof and discards its connection', async () => {
  const db = database({ commitError: true })
  await assert.rejects(db.adapter.provisionIntent(db.intent), /ack lost/)
  assert.equal(db.snapshot().intents.size, 1); assert.ok(db.releases[0] instanceof Error)
  await assert.rejects(db.adapter.sealIntent({ intentId }), /ack lost/)
  assert.equal(db.snapshot().intents.get(intentId).state, 'SEALED'); assert.ok(db.releases[1] instanceof Error)
})

test('a new adapter after lost claim acknowledgement counts the persisted hold instead of inventing zero', async () => {
  let loseAck = false
  const db = database({ commitError: () => loseAck }); await db.adapter.provisionIntent(db.intent)
  loseAck = true
  await assert.rejects(db.adapter.admitDispatch(input), /ack lost/)
  assert.equal(db.snapshot().scope.reserved_micro_usd, '110000')
  loseAck = false
  const restarted = createSupplierAttemptAdmission({ pool: db.pool, manifest })
  const proof = await restarted.sealIntent({ intentId })
  assert.equal(proof.sealedClaimCount, '1'); assert.equal(proof.zeroDispatch, false)
  assert.equal((await restarted.admitDispatch(input)).fresh, false)
})
test('an intent row from another scope or policy cannot yield a proof or permit', async () => {
  for (const patch of [{ scope_id: 'other-scope' }, { policy_sha256: 'e'.repeat(64) }, { native_environment: 'live' }]) {
    const db = database(); await db.adapter.provisionIntent(db.intent)
    Object.assign(db.snapshot().intents.get(intentId), patch)
    await assert.rejects(db.adapter.readIntentProof({ intentId }), { code: 'supplier_attempt_intent_conflict' })
    await assert.rejects(db.adapter.admitDispatch(input), { code: 'supplier_attempt_intent_conflict' })
    assert.equal(db.snapshot().attempts.size, 0)
  }
})
test('protected operations explicitly use READ COMMITTED for fresh post-lock claim counts', async () => {
  const db = database(); await db.adapter.provisionIntent(db.intent)
  await db.adapter.admitDispatch(input)
  await db.adapter.sealIntent({ intentId })
  await db.adapter.readIntentProof({ intentId })
  assert.equal(db.queries.filter(({ sql }) => sql === 'BEGIN ISOLATION LEVEL READ COMMITTED').length, 4)
  assert.equal(db.queries.some(({ sql }) => sql === 'BEGIN'), false)
})
