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
import http from 'node:http'
import https from 'node:https'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { createEgressGate, startEgressGate } from './egress-gate.mjs'
const body = JSON.stringify({ model: 'fixture-a', messages: [{ role: 'user', content: 'hello' }], max_tokens: 768 })
const strict = { textOnly: 'true', allowedModels: '["fixture-a","fixture-b"]', admissionRequired: 'true' }
function permit(input) { const { signal: _signal, ...binding } = input; return { ...binding, fresh: true } }
function deferred() { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
async function listen(server) { server.listen(0, '127.0.0.1'); await once(server, 'listening'); return server.address().port }
async function close(server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) }
async function fixture(t, admission, options = {}, handler = (_req, res) => res.end('{"ok":true}')) {
  const received = [], events = []
  const supplier = https.createServer({ key, cert }, async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk)
    received.push({ body: Buffer.concat(chunks), headers: req.headers }); handler(req, res)
  })
  const origin = `https://127.0.0.1:${await listen(supplier)}`
  const gate = createEgressGate({ supplierOrigin: origin, ca: cert, ...strict, admission, onEvent: value => events.push(value), ...options })
  const port = await listen(gate)
  t.after(async () => { await close(gate); await close(supplier) })
  return { port, origin, received, events }
}
function send(port, authorization = 'Bearer synthetic') {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: '/v1/chat/completions', method: 'POST', headers: { authorization, 'x-egress-request-id': 'caller-supplied-id' } }, res => {
      const chunks = []; res.on('data', chunk => chunks.push(chunk)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString(), headers: res.headers }))
      res.on('error', reject)
    }); req.on('error', reject); req.end(body)
  })
}

test('required admission validates flag, strict text and trusted adapter before listen', () => {
  for (const extra of [{}, { admission: {} }, { admission: { admitDispatch: true } }, { admissionRequired: 'TRUE' }, { textOnly: 'false', admission: { admitDispatch() {} } }]) {
    assert.throws(() => createEgressGate({ supplierOrigin: 'https://supplier', ...strict, ...extra }))
  }
  assert.throws(() => startEgressGate({ SUB2API_EGRESS_SUPPLIER_ORIGIN: 'https://supplier', SUB2API_EGRESS_TEXT_ONLY: 'true', SUB2API_EGRESS_ALLOWED_MODELS: strict.allowedModels, SUB2API_EGRESS_ADMISSION_REQUIRED: 'true' }))
})
test('a declined or throwing adapter never opens a supplier request', async t => {
  for (const admitDispatch of [async () => false, async () => null, async () => { throw new Error('Database unavailable, synthetic secret') }, async input => ({ ...permit(input), fresh: false }), async input => ({ ...permit(input), fresh: 'true' })]) {
    const env = await fixture(t, { admitDispatch })
    const response = await send(env.port)
    assert.equal(response.status, 503); assert.equal(env.received.length, 0)
    assert.equal(JSON.parse(response.body).error.code, 'egress_admission_unavailable')
    assert.equal(response.body.includes('secret'), false)
  }
})
test('fresh permits bind every actual dispatch field', async t => {
  for (const field of ['attemptId', 'supplierOrigin', 'path', 'bodySha256', 'modelId', 'credentialSha256']) {
    const env = await fixture(t, { admitDispatch: async input => ({ ...permit(input), [field]: 'wrong' }) })
    assert.equal((await send(env.port)).status, 503); assert.equal(env.received.length, 0)
  }
})
test('only a fresh matching permit authorizes dispatch and binds the forwarded credential/body', async t => {
  let input
  const env = await fixture(t, { admitDispatch: async request => { input = request; return permit(request) } })
  assert.equal((await send(env.port)).status, 200); assert.equal(env.received.length, 1)
  assert.notEqual(input.attemptId, 'caller-supplied-id')
  assert.equal(input.supplierOrigin, env.origin); assert.equal(input.path, '/v1/chat/completions')
  assert.equal(input.bodySha256, createHash('sha256').update(env.received[0].body).digest('hex'))
  assert.equal(input.credentialSha256, createHash('sha256').update('Bearer synthetic').digest('hex'))
  assert.equal(input.modelId, 'fixture-a'); assert.equal(input.signal.aborted, false)
  assert.equal(JSON.stringify(env.events).includes(input.credentialSha256), false)
})
test('supplier remains untouched until the durable admission promise resolves', async t => {
  const entered = deferred(), commit = deferred()
  const env = await fixture(t, { admitDispatch: async input => { entered.resolve(input); await commit.promise; return permit(input) } })
  const response = send(env.port)
  await entered.promise; assert.equal(env.received.length, 0)
  commit.resolve(); assert.equal((await response).status, 200); assert.equal(env.received.length, 1)
})
test('timeout aborts admission and a late committed permit cannot dispatch or refund', async t => {
  const entered = deferred(), commit = deferred()
  let releases = 0
  const env = await fixture(t, { admitDispatch: async input => { entered.resolve(input); await commit.promise; return permit(input) }, release() { releases++ } }, { timeoutMs: 40 })
  const response = send(env.port)
  const input = await entered.promise
  assert.equal((await response).status, 504); assert.equal(input.signal.aborted, true)
  commit.resolve(); await new Promise(resolve => setImmediate(resolve))
  assert.equal(env.received.length, 0); assert.equal(releases, 0)
})
test('client cancellation aborts a waiting adapter, even if it later reports commit', async t => {
  const entered = deferred(), commit = deferred()
  const env = await fixture(t, { admitDispatch: async input => { entered.resolve(input); await commit.promise; return permit(input) } })
  const req = http.request({ hostname: '127.0.0.1', port: env.port, path: '/v1/chat/completions', method: 'POST' })
  req.on('error', () => {}); req.end(body)
  const input = await entered.promise
  const aborted = once(input.signal, 'abort'); req.destroy(); await aborted
  commit.resolve(); await new Promise(resolve => setImmediate(resolve))
  assert.equal(env.received.length, 0)
})
test('absolute deadline blocks a permit whose microtask runs before a delayed timer', async t => {
  const env = await fixture(t, { admitDispatch: async input => {
    const until = Date.now() + 60; while (Date.now() < until) { /* Deliberately block this test event loop. */ }
    return permit(input)
  } }, { timeoutMs: 20 })
  assert.equal((await send(env.port)).status, 504); assert.equal(env.received.length, 0)
})
test('each HTTP retry receives a new attempt id and a replayed permit cannot authorize it', async t => {
  let previous
  const attempts = []
  const env = await fixture(t, { admitDispatch: async input => {
    attempts.push(input.attemptId)
    if (previous) return previous
    previous = permit(input); return previous
  } })
  assert.equal((await send(env.port)).status, 200)
  assert.equal((await send(env.port)).status, 503)
  assert.notEqual(attempts[0], attempts[1]); assert.equal(env.received.length, 1)
})
test('wrong credentials are available to trusted policy and never exposed in ordinary events', async t => {
  const expected = createHash('sha256').update('Bearer synthetic').digest('hex')
  const env = await fixture(t, { admitDispatch: async input => input.credentialSha256 === expected ? permit(input) : false })
  const denied = await send(env.port, 'Bearer wrong')
  assert.equal(denied.status, 503); assert.equal(env.received.length, 0)
  assert.equal(JSON.stringify(env.events).includes('credential'), false)
  assert.equal(JSON.stringify(denied.headers).includes('credential'), false)
})
test('commit uncertainty and every supplier response leave release/settlement to trusted accounting', async t => {
  let releases = 0, settled = 0, durableClaims = 0
  const accounting = { release() { releases++ }, settle() { settled++ } }
  const uncertain = await fixture(t, { ...accounting, admitDispatch: async () => { durableClaims++; throw new Error('Commit acknowledgement lost') } })
  assert.equal((await send(uncertain.port)).status, 503); assert.equal(uncertain.received.length, 0)
  for (const status of [200, 400, 500]) {
    const env = await fixture(t, { ...accounting, admitDispatch: async input => { durableClaims++; return permit(input) } }, {}, (_req, res) => { res.statusCode = status; res.end('{}') })
    assert.equal((await send(env.port)).status, status); assert.equal(env.received.length, 1)
  }
  assert.equal(durableClaims, 4); assert.equal(releases, 0); assert.equal(settled, 0)
})
test('disabled admission retains existing behavior and the enabled method is captured at startup', async t => {
  const off = await fixture(t, { admitDispatch: async () => { throw new Error('Must not run') } }, { admissionRequired: 'false' })
  assert.equal((await send(off.port)).status, 200)
  const adapter = { admitDispatch: async input => permit(input) }
  const captured = await fixture(t, adapter)
  adapter.admitDispatch = async () => false
  assert.equal((await send(captured.port)).status, 200)
})
test('after admission, SSE cancellation aborts upstream without releasing the durable claim', async t => {
  let input, releases = 0
  const closed = deferred()
  const env = await fixture(t, { admitDispatch: async request => { input = request; return permit(request) }, release() { releases++ } }, {}, (_req, res) => {
    res.on('close', () => closed.resolve()); res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('data: first\n\n')
  })
  await new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port: env.port, path: '/v1/chat/completions', method: 'POST' }, res => {
      res.once('data', () => { res.destroy(); resolve() })
    }); req.on('error', reject); req.end(body)
  })
  await closed.promise
  assert.equal(input.signal.aborted, true); assert.equal(releases, 0); assert.equal(env.received.length, 1)
})
test('after admission, supplier timeout never refunds a possibly billable attempt', async t => {
  let input, releases = 0
  const env = await fixture(t, { admitDispatch: async request => { input = request; return permit(request) }, release() { releases++ } }, { timeoutMs: 40 }, () => {})
  assert.equal((await send(env.port)).status, 504)
  assert.equal(env.received.length, 1); assert.equal(input.signal.aborted, true); assert.equal(releases, 0)
})
