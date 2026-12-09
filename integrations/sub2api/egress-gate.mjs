import { createEgressTextPolicy, EgressTextPolicyError } from './egress-text-policy.mjs'
import http from 'node:http'
import https from 'node:https'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const allowedPath = '/v1/chat/completions'
const loggingSafePaths = new Set([allowedPath, '/v1/responses'])
const loggedMethods = new Set(['POST', 'GET', 'HEAD', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'CONNECT'])
const responseHeaders = ['content-type', 'content-encoding', 'content-length', 'cache-control', 'x-request-id', 'x-client-request-id', 'retry-after']

function boundedInteger(value, fallback, maximum, name) {
  const number = value === undefined ? fallback : Number(value)
  if (!Number.isSafeInteger(number) || number < 1 || number > maximum) throw new Error(`Invalid ${name}`)
  return number
}
function supplierURL(origin) {
  if (typeof origin !== 'string' || origin !== origin.trim() || /[?#]/.test(origin)) throw new Error('Invalid supplier origin')
  let url
  try { url = new URL(origin) } catch { throw new Error('Invalid supplier origin') }
  if ((origin !== url.origin && origin !== url.origin + '/') || url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Supplier must be a fixed HTTPS origin without credentials or a path')
  }
  return new URL(allowedPath, url.origin)
}

/** Fixed-target protocol boundary only; this does not meter or cap supplier cost.
 * HTTP listeners belong on a private native-to-gate network. TLS is optional
 * on that listener; outbound supplier TLS verification is always mandatory. */
export function createEgressGate({ supplierOrigin, ca, tls, maxBodyBytes, timeoutMs, textOnly, allowedModels, admissionRequired, admission, onEvent = () => {} } = {}) {
  const target = supplierURL(supplierOrigin)
  const textPolicy = createEgressTextPolicy({ enabled: textOnly, allowedModels })
  if (admissionRequired !== undefined && admissionRequired !== 'true' && admissionRequired !== 'false') throw new Error('Invalid admission flag')
  const method = admission?.admitDispatch
  if (admission !== undefined && typeof method !== 'function') throw new Error('Invalid trusted admission adapter')
  if (admissionRequired === 'true' && (!textPolicy || !method)) throw new Error('Required admission needs strict text and a trusted adapter')
  // Capture the trusted method at construction; HTTP input cannot install or
  // replace it, and later method reassignment does not change this gate.
  const admitDispatch = admissionRequired === 'true' ? method.bind(admission) : null
  const bodyLimit = boundedInteger(maxBodyBytes, 65536, 1048576, 'body limit')
  const deadline = boundedInteger(timeoutMs, 120000, 600000, 'timeout')
  if (tls && (!tls.cert || !tls.key)) throw new Error('Listener TLS requires both certificate and key')
  function log(event) { try { onEvent(event) } catch { /* Logging cannot interrupt the request boundary. */ } }
  function context(req) {
    return { requestId: randomUUID(), method: loggedMethods.has(req.method) ? req.method : 'invalid',
      path: loggingSafePaths.has(req.url) ? req.url : 'invalid' }
  }
  const handledSockets = new WeakSet()
  const handle = (req, res) => {
    handledSockets.add(req.socket)
    const event = context(req)
    const expiresAt = Date.now() + deadline
    const admissionAbort = new AbortController()
    let decision = 'block', finalStatus = 499, upstream, upstreamResponse, ended = false, failed = false
    res.setHeader('x-egress-request-id', event.requestId)
    const timer = setTimeout(() => fail(504, 'egress_timeout'), deadline)
    timer.unref()
    function stopUpstream() { admissionAbort.abort(); upstreamResponse?.destroy(); upstream?.destroy() }
    function complete() {
      if (ended) return
      ended = true; clearTimeout(timer)
      log({ ...event, decision, status: res.writableFinished ? res.statusCode : finalStatus })
    }
    function fail(status, code) {
      if (failed || ended) return
      failed = true
      finalStatus = status
      stopUpstream()
      if (res.destroyed || res.writableEnded) return
      if (res.headersSent) { res.destroy(); return }
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', connection: 'close' })
      res.end(JSON.stringify({ error: { code, message: 'The upstream request could not be completed.' } }))
      req.resume()
    }
    res.once('finish', complete)
    res.once('close', () => { if (!res.writableFinished) stopUpstream(); complete() })
    req.once('aborted', () => { stopUpstream(); complete(); res.destroy() })
    req.once('error', () => fail(400, 'egress_invalid_request'))
    if (req.method !== 'POST' || req.url !== allowedPath) { fail(403, 'egress_path_denied'); return }
    const declaredLength = req.headers['content-length']
    if (declaredLength !== undefined && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > bodyLimit)) {
      fail(413, 'egress_body_too_large'); return
    }
    const chunks = []
    let size = 0, rejected = false
    req.on('data', chunk => {
      if (rejected) return
      size += chunk.length
      if (size > bodyLimit) { rejected = true; chunks.length = 0; fail(413, 'egress_body_too_large'); return }
      chunks.push(chunk)
    })
    async function dispatch() {
      if (rejected || ended || res.writableEnded || res.destroyed) return
      let body = Buffer.concat(chunks)
      if (textPolicy) {
        try { body = textPolicy(body, req.headers) } catch (error) {
          fail(error instanceof EgressTextPolicyError ? error.status : 400,
            error instanceof EgressTextPolicyError ? error.code : 'egress_text_invalid_request')
          return
        }
        if (body.length > bodyLimit) { fail(413, 'egress_body_too_large'); return }
      }
      const headers = { 'content-type': 'application/json', 'content-length': String(body.length), 'x-egress-request-id': event.requestId }
      for (const name of ['content-type', 'authorization', 'accept']) {
        if (typeof req.headers[name] === 'string') headers[name] = req.headers[name]
      }
      if (textPolicy) headers['content-type'] = 'application/json'
      if (admitDispatch) {
        const binding = Object.freeze({
          attemptId: event.requestId, supplierOrigin: target.origin, path: allowedPath,
          bodySha256: createHash('sha256').update(body).digest('hex'),
          modelId: JSON.parse(body.toString('utf8')).model,
          credentialSha256: headers.authorization === undefined ? null : createHash('sha256').update(headers.authorization).digest('hex'),
        })
        let permit
        try { permit = await admitDispatch(Object.freeze({ ...binding, signal: admissionAbort.signal })) }
        catch { fail(503, 'egress_admission_unavailable'); return }
        // A commit may finish after the client/deadline is gone. Do not send or
        // refund: the adapter owns durable state, including ambiguous commits.
        if (failed || ended || res.destroyed || res.writableEnded || req.aborted || admissionAbort.signal.aborted) return
        if (Date.now() >= expiresAt) { fail(504, 'egress_timeout'); return }
        if (!permit || typeof permit !== 'object' || Array.isArray(permit) || permit.fresh !== true ||
            Object.entries(binding).some(([key, value]) => permit[key] !== value)) {
          fail(503, 'egress_admission_unavailable'); return
        }
      }
      decision = 'allow'
      // URL is reconstructed once from trusted configuration; caller Host,
      // absolute-form URLs, proxy headers and redirects never choose a target.
      upstream = https.request(target, { method: 'POST', headers, ca, rejectUnauthorized: true, agent: false }, response => {
        upstreamResponse = response
        if (response.statusCode >= 300 && response.statusCode < 400) { fail(502, 'egress_redirect_denied'); return }
        if (ended || res.destroyed) { stopUpstream(); return }
        const safeHeaders = {}
        for (const name of responseHeaders) {
          if (response.headers[name] !== undefined) safeHeaders[name] = response.headers[name]
        }
        res.writeHead(response.statusCode ?? 502, safeHeaders)
        response.once('error', () => fail(502, 'egress_upstream_unavailable'))
        response.once('aborted', () => fail(502, 'egress_upstream_unavailable'))
        // Node pipe propagates writable backpressure without buffering SSE.
        response.pipe(res)
      })
      upstream.once('error', () => fail(502, 'egress_upstream_unavailable'))
      upstream.end(body)
    }
    req.once('end', () => { void dispatch().catch(() => fail(502, 'egress_upstream_unavailable')) })
  }
  const server = tls ? https.createServer({ key: tls.key, cert: tls.cert }, handle) : http.createServer(handle)
  server.requestTimeout = deadline
  server.headersTimeout = Math.min(deadline, 30000)
  server.keepAliveTimeout = 5000
  server.maxHeadersCount = 64
  const rejectSocket = (socket, event, status = 403) => {
    log({ ...event, decision: 'block', status })
    if (socket.writable) socket.end(`HTTP/1.1 ${status} Denied\r\nConnection: close\r\nContent-Length: 0\r\nx-egress-request-id: ${event.requestId}\r\n\r\n`)
    else socket.destroy()
  }
  server.on('connect', (req, socket) => rejectSocket(socket, context(req)))
  server.on('upgrade', (req, socket) => rejectSocket(socket, context(req)))
  server.on('clientError', (_error, socket) => {
    if (handledSockets.has(socket)) { socket.end(); return }
    rejectSocket(socket, { requestId: randomUUID(), method: 'invalid', path: 'invalid' }, 400)
  })
  return server
}

export function startEgressGate(env = process.env, admission) {
  const read = name => env[name] ? readFileSync(env[name]) : undefined
  const certFile = env.SUB2API_EGRESS_TLS_CERT_FILE, keyFile = env.SUB2API_EGRESS_TLS_KEY_FILE
  if (Boolean(certFile) !== Boolean(keyFile)) throw new Error('Listener TLS requires certificate and key files')
  const server = createEgressGate({
    supplierOrigin: env.SUB2API_EGRESS_SUPPLIER_ORIGIN,
    admissionRequired: env.SUB2API_EGRESS_ADMISSION_REQUIRED,
    admission,
    textOnly: env.SUB2API_EGRESS_TEXT_ONLY,
    allowedModels: env.SUB2API_EGRESS_ALLOWED_MODELS,
    ca: read('SUB2API_EGRESS_CA_FILE'),
    tls: certFile ? { cert: read('SUB2API_EGRESS_TLS_CERT_FILE'), key: read('SUB2API_EGRESS_TLS_KEY_FILE') } : undefined,
    maxBodyBytes: env.SUB2API_EGRESS_MAX_BODY_BYTES,
    timeoutMs: env.SUB2API_EGRESS_TIMEOUT_MS,
    onEvent: event => process.stdout.write(JSON.stringify(event) + '\n'),
  })
  const port = boundedInteger(env.SUB2API_EGRESS_PORT, 8099, 65535, 'listener port')
  server.listen(port, env.SUB2API_EGRESS_HOST || '127.0.0.1')
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const server = startEgressGate()
    server.on('error', () => { process.stderr.write('Egress listener failed.\n'); process.exitCode = 1 })
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
      server.close(); server.closeAllConnections()
    })
  } catch {
    process.stderr.write('Invalid egress configuration.\n'); process.exitCode = 1
  }
}
