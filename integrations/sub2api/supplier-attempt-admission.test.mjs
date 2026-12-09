import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSupplierAttemptAdmission } from './supplier-attempt-admission.mjs'
const pool = { connect: async () => { throw new Error('Constructor must not connect') } }
const manifest = {
  scopeId: 'synthetic-scope', deploymentId: 'synthetic-deployment', environment: 'test', capMicroUsd: '550000',
  policyEvidenceRef: 'synthetic-only:not-real-price-proof', policyEvidenceSha256: 'a'.repeat(64),
  quotes: ['fixture-a', 'fixture-b'].map(modelId => ({ supplierOrigin: 'https://supplier.test', credentialSha256: 'b'.repeat(64), modelId, upperBoundMicroUsd: '110000' })),
}
for (const patch of [
  { currency: 'EUR' }, { quotes: manifest.quotes.map(quote => ({ ...quote, unreviewedMultiplier: 2 })) },
  { capMicroUsd: 550000 }, { capMicroUsd: '0' }, { capMicroUsd: '01' }, { capMicroUsd: '1.1' }, { capMicroUsd: '1e6' },
  { capMicroUsd: '9223372036854775808' }, { environment: 'production' }, { deploymentId: '' },
  { policyEvidenceSha256: 'invalid' }, { quotes: [] }, { quotes: [manifest.quotes[0]] },
  { quotes: [...manifest.quotes, manifest.quotes[0]] },
  { quotes: manifest.quotes.map(quote => ({ ...quote, upperBoundMicroUsd: '550001' })) },
  { quotes: manifest.quotes.map(quote => ({ ...quote, upperBoundMicroUsd: 110000 })) },
  { quotes: manifest.quotes.map(quote => ({ ...quote, supplierOrigin: 'http://supplier.test' })) },
  { quotes: manifest.quotes.map(quote => ({ ...quote, credentialSha256: null })) },
  { quotes: manifest.quotes.map(quote => ({ ...quote, modelId: 'OPENROUTER/AUTO' })) },
]) test(`rejects malformed trusted configuration ${JSON.stringify(patch)}`, () => {
  assert.throws(() => createSupplierAttemptAdmission({ pool, manifest: { ...manifest, ...patch } }), error => error.code === 'supplier_attempt_config_invalid')
})
test('constructs without DB access and hashes canonical immutable quote configuration', () => {
  const first = createSupplierAttemptAdmission({ pool, manifest })
  const reversed = createSupplierAttemptAdmission({ pool, manifest: { ...manifest, quotes: [...manifest.quotes].reverse() } })
  assert.equal(first.manifestSha256, reversed.manifestSha256)
  assert.match(first.manifestSha256, /^[a-f0-9]{64}$/)
  assert.notEqual(first.manifestSha256, createSupplierAttemptAdmission({ pool, manifest: { ...manifest, capMicroUsd: '550001' } }).manifestSha256)
})
const input = { attemptId: '12345678-1234-4234-8234-123456789012', supplierOrigin: 'https://supplier.test',
  path: '/v1/chat/completions', bodySha256: 'c'.repeat(64), modelId: 'fixture-a', credentialSha256: 'b'.repeat(64) }
function deferred() { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
function controlledDatabase(options = {}) {
  const queries = [], releases = []
  let adapter
  const config = options.manifest ?? manifest
  const client = {
    async query(sql, values) {
      queries.push({ sql, values })
      const overridden = await options.query?.(sql, values)
      if (overridden) return overridden
      if (sql.startsWith('SELECT * FROM supplier_attempt_scope')) return { rows: [{
        scope_id: config.scopeId, deployment_id: config.deploymentId, environment: config.environment,
        cap_micro_usd: config.capMicroUsd, reserved_micro_usd: options.reserved ?? '0', status: 'active',
        policy_evidence_ref: config.policyEvidenceRef, policy_evidence_sha256: config.policyEvidenceSha256,
        manifest_sha256: adapter.manifestSha256, protocol_version: 1, intent_required: false,
      }] }
      if (sql.startsWith('SELECT * FROM supplier_attempt_reservation')) return { rows: [] }
      return { rows: [], rowCount: 1 }
    },
    release(error) { releases.push(error) },
  }
  adapter = createSupplierAttemptAdmission({ pool: { connect: async () => client }, manifest: config })
  return { adapter, queries, releases }
}
test('a fresh permit is returned only after COMMIT acknowledgement', async () => {
  const entered = deferred(), finish = deferred()
  const db = controlledDatabase({ query: async sql => { if (sql === 'COMMIT') { entered.resolve(); await finish.promise } } })
  let returned = false
  const result = db.adapter.admitDispatch(input).then(value => { returned = true; return value })
  await entered.promise; assert.equal(returned, false)
  finish.resolve(); assert.deepEqual(await result, { ...input, fresh: true })
  assert.equal(db.queries[0].sql, 'BEGIN'); assert.equal(db.queries.at(-1).sql, 'COMMIT')
  assert.deepEqual(db.releases, [undefined])
})
test('COMMIT acknowledgement loss gives no permit and discards the uncertain connection', async () => {
  const error = new Error('Commit acknowledgement lost')
  const db = controlledDatabase({ query: async sql => { if (sql === 'COMMIT') throw error } })
  await assert.rejects(db.adapter.admitDispatch(input), value => value === error)
  assert.equal(db.queries.at(-1).sql, 'COMMIT')
  assert.equal(db.queries.filter(query => query.sql.startsWith('UPDATE')).length, 1)
  assert.ok(db.releases[0] instanceof Error)
})
test('failed rollback preserves the original error and poisons the connection', async () => {
  const error = new Error('Scope lookup failed')
  const db = controlledDatabase({ query: async sql => {
    if (sql.startsWith('SELECT * FROM supplier_attempt_scope')) throw error
    if (sql === 'ROLLBACK') throw new Error('Rollback failed')
  } })
  await assert.rejects(db.adapter.admitDispatch(input), value => value === error)
  assert.equal(db.queries.at(-1).sql, 'ROLLBACK'); assert.ok(db.releases[0] instanceof Error)
})
test('constructor snapshots prevent callers mutating quote prices after hashing', async () => {
  const mutable = structuredClone(manifest)
  const db = controlledDatabase({ manifest: mutable })
  const original = db.adapter.manifestSha256
  mutable.quotes[0].upperBoundMicroUsd = '1'
  assert.equal((await db.adapter.admitDispatch(input)).fresh, true)
  const insert = db.queries.find(query => query.sql.startsWith('INSERT INTO supplier_attempt_reservation'))
  assert.equal(insert.values[7], '110000'); assert.equal(db.adapter.manifestSha256, original)
})
test('input and quote mismatches fail before database work', async () => {
  const adapter = createSupplierAttemptAdmission({ pool, manifest })
  await assert.rejects(adapter.admitDispatch({ ...input, attemptId: 'not-a-uuid' }), { code: 'supplier_attempt_input_invalid' })
  await assert.rejects(adapter.admitDispatch({ ...input, credentialSha256: null }), { code: 'supplier_attempt_input_invalid' })
  await assert.rejects(adapter.admitDispatch({ ...input, credentialSha256: 'd'.repeat(64) }), { code: 'supplier_attempt_quote_denied' })
  const controller = new AbortController(); controller.abort()
  await assert.rejects(adapter.admitDispatch({ ...input, signal: controller.signal }), { code: 'supplier_attempt_aborted' })
})
test('integer microUSD values above Number precision remain exact at budget comparison and SQL', async () => {
  const config = { ...manifest, capMicroUsd: '9007199254740995', quotes: manifest.quotes.map(quote => ({ ...quote, upperBoundMicroUsd: '9007199254740994' })) }
  const allowed = controlledDatabase({ manifest: config, reserved: '1' })
  assert.equal((await allowed.adapter.admitDispatch(input)).fresh, true)
  assert.equal(allowed.queries.find(query => query.sql.startsWith('INSERT INTO supplier_attempt_reservation')).values[7], '9007199254740994')
  const blocked = controlledDatabase({ manifest: config, reserved: '2' })
  await assert.rejects(blocked.adapter.admitDispatch(input), { code: 'supplier_attempt_budget_exceeded' })
  assert.equal(blocked.queries.some(query => query.sql.startsWith('INSERT')), false)
})
test('global attempt uniqueness conflicts roll back rather than retaining an extra hold', async () => {
  const db = controlledDatabase({ query: async sql => sql.startsWith('INSERT INTO supplier_attempt_reservation') ? { rowCount: 0, rows: [] } : undefined })
  await assert.rejects(db.adapter.admitDispatch(input), { code: 'supplier_attempt_replay_conflict' })
  assert.equal(db.queries.some(query => query.sql.startsWith('UPDATE')), false)
  assert.equal(db.queries.at(-1).sql, 'ROLLBACK')
})
test('readiness requires an active matching provisioned scope without writes or claims', async () => {
  const ready = controlledDatabase({ reserved: '220000' })
  assert.deepEqual(await ready.adapter.assertReady(), { scopeId: manifest.scopeId, manifestSha256: ready.adapter.manifestSha256,
    capMicroUsd: '550000', reservedMicroUsd: '220000', status: 'active' })
  assert.equal(ready.queries.some(({ sql }) => /INSERT|UPDATE|DELETE|FOR UPDATE/.test(sql)), false)
  for (const override of [undefined, { status: 'halted' }, { reserved_micro_usd: '-1' }, { reserved_micro_usd: '550001' }, { manifest_sha256: 'c'.repeat(64) }]) {
    const db = controlledDatabase({ query: async sql => {
      if (sql.startsWith('SELECT * FROM supplier_attempt_scope')) return { rows: override ? [{
        scope_id: manifest.scopeId, deployment_id: manifest.deploymentId, environment: manifest.environment,
        cap_micro_usd: manifest.capMicroUsd, reserved_micro_usd: '0', status: 'active',
        policy_evidence_ref: manifest.policyEvidenceRef, policy_evidence_sha256: manifest.policyEvidenceSha256,
        manifest_sha256: ready.adapter.manifestSha256, ...override,
      }] : [] }
    } })
    await assert.rejects(db.adapter.assertReady())
    assert.equal(db.queries.some(({ sql }) => /INSERT|UPDATE|DELETE/.test(sql)), false)
  }
})
