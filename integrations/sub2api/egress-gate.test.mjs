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
import { test } from 'node:test'
import { createEgressGate } from './egress-gate.mjs'

async function listen(server) {
  server.listen(0, '127.0.0.1'); await once(server, 'listening')
  return server.address().port
}
async function close(server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) }
async function setup(t, handler, options = {}) {
  const received = [], events = []
  const supplier = https.createServer({ key, cert }, async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk)
    received.push({ path: req.url, headers: req.headers, body: Buffer.concat(chunks).toString() })
    handler(req, res)
  })
  const port = await listen(supplier)
  const gate = createEgressGate({ supplierOrigin: `https://127.0.0.1:${port}`, ca: cert, onEvent: event => events.push(event), ...options })
  const gatePort = await listen(gate)
  t.after(async () => { await close(gate); await close(supplier) })
  return { port: gatePort, received, events }
}
function send(port, { path = '/v1/chat/completions', method = 'POST', body = '{}', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers: { 'content-length': Buffer.byteLength(body), ...headers } }, res => {
      const chunks = []; res.on('data', chunk => chunks.push(chunk)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }))
      res.on('error', reject)
    })
    req.on('error', reject); req.end(body)
  })
}

test('rejects unsafe supplier configuration before opening a listener', () => {
  for (const origin of ['http://supplier', 'https://user:pass@supplier', 'https://supplier/path', 'https://supplier?key=secret', 'https://supplier#fragment', 'https://supplier/?', ' https://supplier']) {
    assert.throws(() => createEgressGate({ supplierOrigin: origin }))
  }
  assert.throws(() => createEgressGate({ supplierOrigin: 'https://supplier', timeoutMs: 0 }))
  assert.throws(() => createEgressGate({ supplierOrigin: 'https://supplier', maxBodyBytes: Infinity }))
})
test('blocks every non-exact method/path before any supplier request', async t => {
  const env = await setup(t, (_req, res) => res.end('{}'))
  for (const path of ['/v1/responses', '/v1/chat/completions?x=secret', '/v1/chat/%63ompletions', '//v1/chat/completions', 'https://evil.test/v1/chat/completions']) {
    assert.equal((await send(env.port, { path })).status, 403)
  }
  assert.equal((await send(env.port, { method: 'GET' })).status, 403)
  assert.equal(env.received.length, 0)
  assert.equal(env.events.length, 6)
  assert.equal(JSON.stringify(env.events).includes('secret'), false)
})
test('forwards only fixed HTTPS target and safe headers with a new correlation id', async t => {
  const env = await setup(t, (_req, res) => { res.setHeader('set-cookie', 'secret=1'); res.end('{"ok":true}') })
  const response = await send(env.port, { body: '{"model":"test","max_tokens":768}', headers: {
    authorization: 'Bearer synthetic', host: 'evil.test', 'x-forwarded-host': 'evil.test',
    'proxy-authorization': 'secret', cookie: 'secret=1', 'x-egress-request-id': 'caller-id', 'content-type': 'application/json',
  } })
  assert.equal(response.status, 200); assert.equal(response.body, '{"ok":true}')
  assert.equal(env.received.length, 1)
  const sent = env.received[0]
  assert.equal(sent.path, '/v1/chat/completions'); assert.equal(JSON.parse(sent.body).max_tokens, 768)
  assert.match(sent.headers.host, /^127\.0\.0\.1:/)
  assert.equal(sent.headers.authorization, 'Bearer synthetic')
  for (const name of ['x-forwarded-host', 'proxy-authorization', 'cookie']) assert.equal(sent.headers[name], undefined)
  assert.equal(response.headers['set-cookie'], undefined)
  assert.equal(sent.headers['x-egress-request-id'], response.headers['x-egress-request-id'])
  assert.notEqual(sent.headers['x-egress-request-id'], 'caller-id')
  assert.equal(JSON.stringify(env.events).includes('synthetic'), false)
})
test('rejects an oversized buffered request before dispatch', async t => {
  const env = await setup(t, (_req, res) => res.end('{}'), { maxBodyBytes: 8 })
  assert.equal((await send(env.port, { body: '123456789' })).status, 413)
  assert.equal(env.received.length, 0)
})
test('does not follow supplier redirects or retry supplier failures', async t => {
  const env = await setup(t, (_req, res) => { res.writeHead(307, { location: 'https://evil.test' }); res.end() })
  assert.equal((await send(env.port)).status, 502)
  assert.equal(env.received.length, 1)
  const failed = await setup(t, (_req, res) => { res.statusCode = 503; res.end('unavailable') })
  assert.equal((await send(failed.port)).status, 503)
  assert.equal(failed.received.length, 1)
})
test('requires trusted TLS even for configured supplier', async t => {
  const env = await setup(t, (_req, res) => res.end('{}'), { ca: undefined })
  assert.equal((await send(env.port)).status, 502)
  assert.equal(env.received.length, 0)
})
test('enforces a total request deadline', async t => {
  const env = await setup(t, () => {}, { timeoutMs: 80 })
  assert.equal((await send(env.port)).status, 504)
})
test('streams SSE without buffering the complete supplier response', async t => {
  let finish
  const released = new Promise(resolve => { finish = resolve })
  const env = await setup(t, async (_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('data: first\n\n')
    await released; res.end('data: [DONE]\n\n')
  })
  await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: env.port, path: '/v1/chat/completions', method: 'POST' }, res => {
      let text = ''; res.on('data', chunk => { text += chunk; finish() });
      res.on('end', () => { assert.equal(text, 'data: first\n\ndata: [DONE]\n\n'); resolve() }); res.on('error', reject)
    }); req.on('error', reject); req.end('{}')
  })
})
test('client cancellation closes the supplier response', async t => {
  let supplierClosed
  const closed = new Promise(resolve => { supplierClosed = resolve })
  const env = await setup(t, (_req, res) => {
    res.on('close', supplierClosed); res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('data: first\n\n')
  })
  await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: env.port, path: '/v1/chat/completions', method: 'POST' }, res => {
      res.once('data', () => { res.destroy(); resolve() });
    }); req.on('error', reject); req.end('{}')
  })
  await Promise.race([closed, new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error('Supplier not cancelled')), 1000); timer.unref() })])
})
test('blocks CONNECT tunnels and protocol upgrades', async t => {
  const { connect } = await import('node:net')
  const env = await setup(t, (_req, res) => res.end('{}'))
  for (const raw of [
    'CONNECT supplier:443 HTTP/1.1\r\nHost: supplier\r\n\r\n',
    'GET /v1/chat/completions HTTP/1.1\r\nHost: supplier\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n',
  ]) {
    const response = await new Promise((resolve, reject) => {
      const socket = connect(env.port, '127.0.0.1', () => socket.write(raw))
      let text = ''; socket.on('data', chunk => { text += chunk }); socket.on('end', () => resolve(text)); socket.on('error', reject)
    })
    assert.match(response, /^HTTP\/1.1 403 /)
  }
  assert.equal(env.received.length, 0)
})
test('chunked oversize and stalled upload never reach the supplier', async t => {
  const env = await setup(t, (_req, res) => res.end('{}'), { maxBodyBytes: 8, timeoutMs: 80 })
  const chunked = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: env.port, path: '/v1/chat/completions', method: 'POST' }, res => {
      res.resume(); res.on('end', () => resolve(res.statusCode))
    })
    req.on('error', reject); req.write('1234'); req.end('56789')
  })
  assert.equal(chunked, 413)
  const stalled = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: env.port, path: '/v1/chat/completions', method: 'POST' }, res => {
      res.resume(); res.on('end', () => { req.destroy(); resolve(res.statusCode) })
    })
    req.on('error', reject); req.write('1')
  })
  assert.equal(stalled, 504); assert.equal(env.received.length, 0)
})
test('cannot disable supplier TLS verification through process environment', async t => {
  const previous = process.env.NODE_TLS_REJECT_UNAUTHORIZED
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
  try {
    const env = await setup(t, (_req, res) => res.end('{}'), { ca: undefined })
    assert.equal((await send(env.port)).status, 502)
    assert.equal(env.received.length, 0)
  } finally {
    if (previous === undefined) delete process.env.NODE_TLS_REJECT_UNAUTHORIZED
    else process.env.NODE_TLS_REJECT_UNAUTHORIZED = previous
  }
})
test('supports an explicitly configured TLS listener', async t => {
  const env = await setup(t, (_req, res) => res.end('{"ok":true}'), { tls: { cert, key } })
  const result = await new Promise((resolve, reject) => {
    const req = https.request({ hostname: '127.0.0.1', port: env.port, path: '/v1/chat/completions', method: 'POST', ca: cert }, res => {
      res.resume(); res.on('end', () => resolve(res.statusCode))
    }); req.on('error', reject); req.end('{}')
  })
  assert.equal(result, 200); assert.equal(env.received.length, 1)
})
test('does not accept normalized path spellings in supplier origin', () => {
  for (const origin of ['https://supplier/.', 'https://supplier/%2e', 'https://supplier/..']) {
    assert.throws(() => createEgressGate({ supplierOrigin: origin }))
  }
})
const strictOptions = { textOnly: 'true', allowedModels: '["fixture-a","fixture-b"]' }
const textBody = { model: 'fixture-a', messages: [{ role: 'user', content: 'hello' }], max_tokens: 768 }
test('strict text configuration fails at construction, including disabled malformed allowlist', () => {
  for (const options of [
    { textOnly: 'TRUE' }, { textOnly: '' }, { textOnly: 'true' },
    { textOnly: 'true', allowedModels: '[]' }, { textOnly: 'false', allowedModels: 'bad' },
  ]) assert.throws(() => createEgressGate({ supplierOrigin: 'https://supplier', ...options }))
})
test('strict egress rejects native rewrites and invalid bodies before supplier dispatch', async t => {
  const env = await setup(t, (_req, res) => res.end('{}'), strictOptions)
  for (const patch of [
    { model: 'third-model' }, { tools: [] }, { max_tokens: undefined }, { max_tokens: 769 },
    { max_completion_tokens: 768 }, { messages: [{ role: 'user', content: ['media'] }] },
    { provider: {} }, { reasoning_effort: 'high' }, { n: 2 }, { max_tokens: 1.5 },
    { messages: [{ role: 'user', content: '😀'.repeat(4096) + 'x' }] },
  ]) {
    const response = await send(env.port, { body: JSON.stringify({ ...textBody, ...patch }), headers: { 'content-type': 'application/json' } })
    assert.equal(response.status, 400)
    assert.equal(env.received.length, 0)
  }
  for (const [body, headers] of [
    [Buffer.from([0xff]), {}], ['{}', { 'content-encoding': 'gzip' }],
    [JSON.stringify(textBody), { 'content-type': 'application/json; charset=utf-16' }],
  ]) {
    assert.equal((await send(env.port, { body, headers })).status, 400)
    assert.equal(env.received.length, 0)
  }
  assert.equal(env.events.every(event => event.decision === 'block'), true)
})
test('strict egress reserializes valid JSON and preserves normal and SSE output', async t => {
  const env = await setup(t, (_req, res) => res.end('{"ok":true}'), strictOptions)
  const raw = '{ "model":"third-model", "model":"fixture-b", "messages":[{"role":"user","content":"hello"}], "max_completion_tokens":768 }'
  assert.equal((await send(env.port, { body: raw, headers: { 'content-type': 'application/json' } })).status, 200)
  assert.equal(env.received.length, 1)
  assert.equal(env.received[0].body.includes('third-model'), false)
  assert.equal(JSON.parse(env.received[0].body).model, 'fixture-b')
  const streamed = await setup(t, (_req, res) => { res.setHeader('content-type', 'text/event-stream'); res.end('data: ok\n\ndata: [DONE]\n\n') }, strictOptions)
  const response = await send(streamed.port, { body: JSON.stringify({ ...textBody, stream: true, stream_options: { include_usage: false } }) })
  assert.equal(response.status, 200); assert.match(response.body, /\[DONE\]/)
  assert.deepEqual(JSON.parse(streamed.received[0].body).stream_options, { include_usage: true })
})

test('disabled strict policy preserves the existing opaque-body forwarding behavior', async t => {
  const env = await setup(t, (_req, res) => res.end('{}'), { ...strictOptions, textOnly: 'false' })
  const body = '{"tools":[],"model":"other"}'
  assert.equal((await send(env.port, { body })).status, 200)
  assert.equal(env.received[0].body, body)
})
