// Synthetic local-test TLS identity; never used outside loopback tests.
const key = `-----BEGIN PRIVATE KEY-----
MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg+oix4TagLgZRDffR
2kZcK5RmpTyK6iFPjsVLmxRxFSihRANCAASBIZeqGzcEUH+IlJsDFUzpbEifeQOE
3jlEQZDWwEJCRxASiOdOOQ8ApaDHxXgsUNd1OX2GdNnc5NJoN3YB/tJ5
-----END PRIVATE KEY-----
`
const cert = `-----BEGIN CERTIFICATE-----
MIIBmTCCAT+gAwIBAgIUe4x6Hjn0PAJ3a9ApSinG/Q3FGpswCgYIKoZIzj0EAwIw
FDESMBAGA1UEAwwJbG9jYWxob3N0MB4XDTI2MTAyNTExNTgxMFoXDTM2MTAyMjEx
NTgxMFowFDESMBAGA1UEAwwJbG9jYWxob3N0MFkwEwYHKoZIzj0CAQYIKoZIzj0D
AQcDQgAEgSGXqhs3BFB/iJSbAxVM6WxIn3kDhN45REGQ1sBCQkcQEojnTjkPAKWg
x8V4LFDXdTl9hnTZ3OTSaDd2Af7SeaNvMG0wHQYDVR0OBBYEFIN56zZvPdf8mCpj
w4VWg8+7a5eZMB8GA1UdIwQYMBaAFIN56zZvPdf8mCpjw4VWg8+7a5eZMA8GA1Ud
EwEB/wQFMAMBAf8wGgYDVR0RBBMwEYIJbG9jYWxob3N0hwR/AAABMAoGCCqGSM49
BAMCA0gAMEUCIGdiE24qcpnjAaqxk/SZDDNXgo0sQrMOoQfp+YpUo+7qAiEAhi72
/JABLYT9b5vSJ5K/9mx6+JI/1s8OP2TnJgCcdog=
-----END CERTIFICATE-----
`
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { createHash } from 'node:crypto'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startSupplierAdmissionGate } from './supplier-admission-gate.mjs'
import { createSupplierAttemptAdmission } from './supplier-attempt-admission.mjs'
const hash = value => createHash('sha256').update(value).digest('hex')
const migrationHashes = Object.fromEntries(['0106_supplier_attempt_admission.sql', '0107_supplier_dispatch_intent.sql'].map(name => [name, hash(readFileSync(new URL('../../drizzle/' + name, import.meta.url)))]))
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'supplier-bootstrap-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const manifest = { scopeId: 'synthetic-bootstrap', deploymentId: 'synthetic-bootstrap', environment: 'test', capMicroUsd: '550000',
    policyEvidenceRef: 'synthetic-not-real-price-proof', policyEvidenceSha256: hash('synthetic evidence'),
    quotes: ['fixture-a', 'fixture-b'].map(modelId => ({ supplierOrigin: 'https://supplier.test', credentialSha256: 'b'.repeat(64), modelId, upperBoundMicroUsd: '110000' })) }
  const files = { 'manifest.json': JSON.stringify(manifest), 'evidence': 'synthetic evidence', 'cert.pem': cert, 'key.pem': key }
  for (const [name, value] of Object.entries(files)) writeFileSync(join(dir, name), value)
  const env = {
    SUB2API_SUPPLIER_ADMISSION_DATABASE_URL: 'postgresql://synthetic:synthetic@127.0.0.1:55479/synthetic_test',
    SUB2API_SUPPLIER_ADMISSION_DB_TLS: 'local-test',
    SUB2API_SUPPLIER_ADMISSION_MANIFEST_FILE: join(dir, 'manifest.json'),
    SUB2API_SUPPLIER_ADMISSION_EVIDENCE_FILE: join(dir, 'evidence'),
    SUB2API_EGRESS_ADMISSION_REQUIRED: 'true', SUB2API_EGRESS_TEXT_ONLY: 'true',
    SUB2API_EGRESS_ALLOWED_MODELS: '["fixture-a","fixture-b"]', SUB2API_EGRESS_SUPPLIER_ORIGIN: 'https://supplier.test',
    SUB2API_EGRESS_HOST: '127.0.0.1', SUB2API_EGRESS_PORT: '0',
    SUB2API_EGRESS_TLS_CERT_FILE: join(dir, 'cert.pem'), SUB2API_EGRESS_TLS_KEY_FILE: join(dir, 'key.pem'),
  }
  return { env, manifest, dir }
}
function fakePool(manifest, overrides = {}) {
  const pool = new EventEmitter(), queries = []
  let ended = 0, options
  const digest = createSupplierAttemptAdmission({ pool: { connect() {} }, manifest }).manifestSha256
  const row = { scope_id: manifest.scopeId, deployment_id: manifest.deploymentId, environment: manifest.environment,
    cap_micro_usd: manifest.capMicroUsd, reserved_micro_usd: '0', status: 'active',
    policy_evidence_ref: manifest.policyEvidenceRef, policy_evidence_sha256: manifest.policyEvidenceSha256, manifest_sha256: digest, protocol_version: 1, intent_required: false }
  pool.connect = async () => {
    await overrides.beforeConnect?.()
    return { async query(sql, values) {
      queries.push(sql)
      if (overrides.query) { const result = await overrides.query(sql, values); if (result) return result }
      if (sql.includes('_ai_gateway_migrations')) return { rows: [{ checksum: migrationHashes[values[0]] }], rowCount: 1 }
      if (sql.startsWith('SELECT * FROM supplier_attempt_scope')) return { rows: [row] }
      return { rows: [] }
    }, release() {} }
  }
  pool.end = async () => { ended++; await overrides.end?.() }
  return { pool, queries, get ended() { return ended }, get options() { return options }, createPool(config) { options = config; return pool } }
}
test('only listens after matching migration and existing scope are ready, without provisioning', async t => {
  const { env, manifest } = fixture(t)
  let release
  const wait = new Promise(resolve => { release = resolve })
  const db = fakePool(manifest, { beforeConnect: () => wait })
  const events = []
  const startup = startSupplierAdmissionGate(env, { createPool: db.createPool, onEvent: event => events.push(event) })
  await new Promise(resolve => setTimeout(resolve, 20)); assert.equal(events.length, 0)
  release()
  const runtime = await startup
  assert.ok(runtime.server.listening)
  assert.deepEqual(events, [{ event: 'supplier_admission_gate_ready', port: runtime.server.address().port }])
  assert.equal(db.queries.some(sql => /INSERT|UPDATE|DELETE|CREATE|ALTER/.test(sql)), false)
  assert.equal(await runtime.close(), true)
  assert.equal(db.ended, 1); assert.equal(runtime.server.listening, false)
})
test('explicit DB fields and bounded timeouts cannot inherit unsafe ambient PG options', async t => {
  const { env, manifest } = fixture(t), db = fakePool(manifest)
  const runtime = await startSupplierAdmissionGate(env, { createPool: db.createPool, onEvent() {} })
  t.after(() => runtime.close())
  const options = db.options
  assert.equal(options.connectionString, undefined); assert.equal(options.ssl, false)
  assert.equal(options.application_name, 'wheelrouter-supplier-admission')
  assert.equal(options.database, 'synthetic_test'); assert.equal(options.options, '-c search_path=public')
  assert.equal(options.sslnegotiation, 'postgres'); assert.equal(options.replication, 'false')
  assert.equal(options.connectionTimeoutMillis, 5000); assert.equal(options.statement_timeout, 5000)
  assert.equal(options.lock_timeout, 2000); assert.equal(options.idle_in_transaction_session_timeout, 5000)
})
for (const patch of [
  { SUB2API_EGRESS_ADMISSION_REQUIRED: undefined }, { SUB2API_EGRESS_ADMISSION_REQUIRED: 'false' },
  { SUB2API_EGRESS_TEXT_ONLY: 'TRUE' }, { SUB2API_EGRESS_TEXT_ONLY: 'false' },
  { SUB2API_EGRESS_ALLOWED_MODELS: '["fixture-a","third"]' }, { SUB2API_EGRESS_ALLOWED_MODELS: '["fixture-a","fixture-a"]' },
  { SUB2API_EGRESS_SUPPLIER_ORIGIN: 'https://unquoted.test' },
  { SUB2API_EGRESS_TLS_CERT_FILE: undefined }, { SUB2API_EGRESS_TLS_KEY_FILE: undefined },
  { SUB2API_EGRESS_PORT: '65536' }, { SUB2API_EGRESS_PORT: '1e3' },
  { SUB2API_SUPPLIER_ADMISSION_DATABASE_URL: undefined },
  { SUB2API_SUPPLIER_ADMISSION_DATABASE_URL: 'postgres://u:p@127.0.0.1/' },
  { SUB2API_SUPPLIER_ADMISSION_DATABASE_URL: 'postgres://u:p@127.0.0.1/a/b' },
  { SUB2API_SUPPLIER_ADMISSION_DATABASE_URL: 'postgres://u:p@127.0.0.1/a%2Fb' },
  { SUB2API_SUPPLIER_ADMISSION_DATABASE_URL: 'postgres://u:p@127.0.0.1/db?sslmode=disable' },
  { SUB2API_SUPPLIER_ADMISSION_DATABASE_URL: 'postgres://u:p@127.0.0.1/db?sslmode=verify-full' },
  { SUB2API_SUPPLIER_ADMISSION_DATABASE_URL: 'postgres://u:p@127.0.0.1/db#anything' },
  { SUB2API_SUPPLIER_ADMISSION_DATABASE_URL: 'postgres://u@127.0.0.1/db' },
  { SUB2API_SUPPLIER_ADMISSION_DATABASE_URL: 'postgres://u:p@localhost/db' },
  { SUB2API_SUPPLIER_ADMISSION_DATABASE_URL: 'postgres://u:p@remote.test/db' },
  { SUB2API_SUPPLIER_ADMISSION_DB_TLS: undefined }, { SUB2API_SUPPLIER_ADMISSION_DB_TLS: 'require' },
  { SUB2API_SUPPLIER_ADMISSION_DB_TLS: 'verify-full' },
]) test(`rejects unsafe or ambiguous configuration before database access ${Object.keys(patch)[0]} ${Object.values(patch)[0]}`, async t => {
  const { env } = fixture(t)
  let connections = 0
  await assert.rejects(startSupplierAdmissionGate({ ...env, ...patch }, { createPool() { connections++; throw new Error('secret postgres password') }, onEvent() {} }),
    { message: 'supplier_admission_config_invalid' })
  assert.equal(connections, 0)
})
test('verify-full pins URL hostname verification even for IPs and ignores TLS-disable environment', async t => {
  const { env, manifest, dir } = fixture(t), db = fakePool(manifest)
  const runtime = await startSupplierAdmissionGate({ ...env, SUB2API_SUPPLIER_ADMISSION_DB_TLS: 'verify-full',
    SUB2API_SUPPLIER_ADMISSION_DB_CA_FILE: join(dir, 'cert.pem'),
    SUB2API_SUPPLIER_ADMISSION_DATABASE_URL: 'postgres://synthetic:synthetic@192.0.2.20/db' }, { createPool: db.createPool, onEvent() {} })
  t.after(() => runtime.close())
  assert.equal(db.options.ssl.rejectUnauthorized, true)
  assert.deepEqual(db.options.ssl.ca, Buffer.from(cert))
  assert.ok(db.options.ssl.checkServerIdentity('attacker.test', { subjectaltname: 'IP Address:192.0.2.21' }) instanceof Error)
  assert.equal(db.options.ssl.checkServerIdentity('attacker.test', { subjectaltname: 'IP Address:192.0.2.20' }), undefined)
})
test('evidence bytes must match the manifest, without interpreting them as price certification', async t => {
  const { env, dir } = fixture(t)
  writeFileSync(join(dir, 'evidence'), 'changed evidence')
  await assert.rejects(startSupplierAdmissionGate(env, { createPool() { assert.fail('must not create pool') }, onEvent() {} }), { message: 'supplier_admission_config_invalid' })
})
for (const condition of ['missing migration', 'changed migration', 'missing table', 'scope mismatch', 'halted scope', 'database unreachable']) test(`never listens or provisions on ${condition}`, async t => {
  const { env, manifest } = fixture(t)
  const events = []
  const db = fakePool(manifest, {
    beforeConnect() { if (condition === 'database unreachable') throw new Error('secret DB URL') },
    query(sql) {
      if (sql.includes('_ai_gateway_migrations') && condition === 'missing migration') return { rows: [] }
      if (sql.includes('_ai_gateway_migrations') && condition === 'changed migration') return { rows: [{ checksum: 'd'.repeat(64) }] }
      if (sql.includes('FROM supplier_attempt_reservation') && condition === 'missing table') throw new Error('secret relation failure')
      if (sql.startsWith('SELECT * FROM supplier_attempt_scope') && condition === 'scope mismatch') return { rows: [] }
      if (sql.startsWith('SELECT * FROM supplier_attempt_scope') && condition === 'halted scope') return { rows: [{ status: 'halted' }] }
    },
  })
  await assert.rejects(startSupplierAdmissionGate(env, { createPool: db.createPool, onEvent: event => events.push(event) }), { message: 'supplier_admission_readiness_failed' })
  assert.equal(db.ended, 1); assert.equal(events.length, 0)
  assert.equal(db.queries.some(sql => /INSERT|UPDATE|DELETE|CREATE|ALTER/.test(sql)), false)
})
test('abort during readiness prevents a late listen and closes the pool', async t => {
  const { env, manifest } = fixture(t), controller = new AbortController()
  let release
  const wait = new Promise(resolve => { release = resolve })
  const db = fakePool(manifest, { beforeConnect: () => wait }), events = []
  const startup = startSupplierAdmissionGate(env, { createPool: db.createPool, signal: controller.signal, onEvent: event => events.push(event) })
  controller.abort(); release()
  await assert.rejects(startup, { message: 'supplier_admission_startup_cancelled' })
  assert.equal(events.length, 0); assert.equal(db.ended, 1)
})
test('idle pool errors safely stop the listener without leaking the original error', async t => {
  const { env, manifest } = fixture(t), db = fakePool(manifest), events = []
  const runtime = await startSupplierAdmissionGate(env, { createPool: db.createPool, onEvent: event => events.push(event) })
  db.pool.emit('error', new Error('postgres://secret-user:secret-pass@secret-host/db'))
  assert.equal(await runtime.close(), true)
  assert.equal(runtime.server.listening, false); assert.equal(db.ended, 1)
  assert.deepEqual(events.at(-1), { event: 'supplier_admission_gate_failed', code: 'supplier_admission_database_unavailable' })
  assert.equal(JSON.stringify(events).includes('secret'), false)
})
test('a listener bind failure closes its pool and reports only a fixed safe error', async t => {
  const { env, manifest } = fixture(t), firstDb = fakePool(manifest)
  const first = await startSupplierAdmissionGate(env, { createPool: firstDb.createPool, onEvent() {} })
  t.after(() => first.close())
  const secondDb = fakePool(manifest)
  await assert.rejects(startSupplierAdmissionGate({ ...env, SUB2API_EGRESS_PORT: String(first.server.address().port) },
    { createPool: secondDb.createPool, onEvent() {} }), { message: 'supplier_admission_listener_failed' })
  assert.equal(secondDb.ended, 1)
})
test('shutdown stops listening immediately and reports an unresponsive pool within five seconds', async t => {
  const { env, manifest } = fixture(t), db = fakePool(manifest, { end: () => new Promise(() => {}) })
  const runtime = await startSupplierAdmissionGate(env, { createPool: db.createPool, onEvent() {} })
  const started = Date.now(), closing = runtime.close()
  assert.equal(runtime.server.listening, false)
  assert.equal(await closing, false)
  assert.ok(Date.now() - started >= 4900 && Date.now() - started < 6500)
  assert.equal(db.ended, 1)
})
test('loopback plaintext is restricted to explicit test manifests', async t => {
  const { env, manifest, dir } = fixture(t)
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ ...manifest, environment: 'live' }))
  await assert.rejects(startSupplierAdmissionGate(env, { createPool() { assert.fail('must not create pool') }, onEvent() {} }), { message: 'supplier_admission_config_invalid' })
})
for (const bytes of [Buffer.from([0xff]), Buffer.from('[]'), Buffer.alloc(256 * 1024 + 1, 32), Buffer.alloc(0)]) test(`rejects malformed or oversized manifest bytes ${bytes.length}`, async t => {
  const { env, dir } = fixture(t)
  writeFileSync(join(dir, 'manifest.json'), bytes)
  await assert.rejects(startSupplierAdmissionGate(env, { createPool() { assert.fail('must not create pool') }, onEvent() {} }), { message: 'supplier_admission_config_invalid' })
})

test('the actual CLI rejects invalid configuration with a nonzero safe error and no stack', () => {
  const result = spawnSync(process.execPath, [new URL('./supplier-admission-gate.mjs', import.meta.url).pathname], {
    env: { SUB2API_SUPPLIER_ADMISSION_DATABASE_URL: 'postgres://secret-user:secret-password@secret-host/private-db' }, encoding: 'utf8', timeout: 5000,
  })
  assert.equal(result.status, 1)
  assert.equal(result.stdout, '')
  assert.equal(result.stderr, 'supplier_admission_config_invalid\n')
})

for (const checksum of [null, 'e'.repeat(64)]) test(`0107 migration must be registered with its exact checksum (${checksum === null ? 'missing' : 'changed'})`, async t => {
  const { env, manifest } = fixture(t)
  const events = []
  const db = fakePool(manifest, { query(sql, values) {
    if (sql.includes('_ai_gateway_migrations') && values[0] === '0107_supplier_dispatch_intent.sql') return { rows: checksum === null ? [] : [{ checksum }] }
  } })
  let running
  t.after(() => running?.close())
  await assert.rejects(async () => { running = await startSupplierAdmissionGate(env, { createPool: db.createPool, onEvent: event => events.push(event) }) }, { message: 'supplier_admission_readiness_failed' })
  assert.equal(events.some(event => event.event === 'supplier_admission_gate_listening'), false)
  assert.equal(db.queries.some(sql => sql.startsWith('SELECT * FROM supplier_attempt_scope')), false)
  assert.equal(db.ended, 1)
})
test('protected intent manifest is rejected before creating a pool because transport is not wired', async t => {
  const { env, manifest, dir } = fixture(t)
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ ...manifest, intentRequired: true }))
  let created = 0
  await assert.rejects(startSupplierAdmissionGate(env, { createPool() { created++; throw new Error('must not create pool') }, onEvent() {} }), { message: 'supplier_admission_config_invalid' })
  assert.equal(created, 0)
})
