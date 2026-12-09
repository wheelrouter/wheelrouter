import { Pool } from 'pg'
import { createHash } from 'node:crypto'
import { constants, readFileSync, openSync, fstatSync, readSync, closeSync } from 'node:fs'
import { checkServerIdentity } from 'node:tls'
import { pathToFileURL } from 'node:url'
import { createEgressGate } from './egress-gate.mjs'
import { createSupplierAttemptAdmission } from './supplier-attempt-admission.mjs'

const PREFIX = 'SUB2API_SUPPLIER_ADMISSION_'
const SHUTDOWN_MS = 5000
const migrationFiles = ['0106_supplier_attempt_admission.sql', '0107_supplier_dispatch_intent.sql']
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const failure = code => new Error(`supplier_admission_${code}`)
function required(value) {
  if (typeof value !== 'string' || !value || value !== value.trim() || /[\p{Cc}\p{Cf}]/u.test(value)) throw failure('config_invalid')
  return value
}
function file(path, maximum) {
  const fd = openSync(required(path), constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const stat = fstatSync(fd)
    if (!stat.isFile() || stat.size < 1 || stat.size > maximum) throw failure('config_invalid')
    const bytes = Buffer.alloc(stat.size + 1)
    let size = 0, count
    while (size < bytes.length && (count = readSync(fd, bytes, size, bytes.length - size, null)) > 0) size += count
    if (size !== stat.size) throw failure('config_invalid')
    return bytes.subarray(0, size)
  } finally { closeSync(fd) }
}
function databaseOptions(env, manifest) {
  const raw = required(env[PREFIX + 'DATABASE_URL'])
  const url = new URL(raw)
  // Do not hand pg a connectionString: its parser can replace explicit TLS.
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || /[?#]/.test(raw) ||
      !/^\/[^/]+$/.test(url.pathname)) throw failure('config_invalid')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const database = required(decodeURIComponent(url.pathname.slice(1)))
  if (database.includes('/') || database.includes('\\')) throw failure('config_invalid')
  const user = required(decodeURIComponent(url.username)), password = required(decodeURIComponent(url.password))
  const port = url.port ? Number(url.port) : 5432
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw failure('config_invalid')
  const mode = env[PREFIX + 'DB_TLS']
  let ssl
  if (mode === 'local-test') {
    if (!['127.0.0.1', '::1'].includes(host) || manifest.environment !== 'test' || env[PREFIX + 'DB_CA_FILE'] !== undefined) throw failure('config_invalid')
    ssl = false
  } else if (mode === 'verify-full') {
    ssl = { ca: file(env[PREFIX + 'DB_CA_FILE'], 1024 * 1024), rejectUnauthorized: true,
      checkServerIdentity: (_name, certificate) => checkServerIdentity(host, certificate) }
  } else throw failure('config_invalid')
  return { host, port, database, user, password, ssl, sslnegotiation: 'postgres',
    // Nonempty options prevent PGOPTIONS inheritance; all identity/TLS and
    // timeout fields are explicit, including no fallback database/password.
    options: '-c search_path=public', client_encoding: 'UTF8', replication: 'false',
    application_name: 'wheelrouter-supplier-admission', max: 5,
    connectionTimeoutMillis: 5000, statement_timeout: 5000, lock_timeout: 2000,
    idle_in_transaction_session_timeout: 5000, query_timeout: 5500, idleTimeoutMillis: 10000 }
}

/** Explicit bootstrap only: never migrates, provisions, derives quotes or
 * releases claims. createPool is a programmatic DB-boundary test seam, not a
 * dynamically loaded driver or an HTTP/configuration-supplied module. */
export async function startSupplierAdmissionGate(env = process.env, { createPool = options => new Pool(options), onEvent = event => process.stdout.write(JSON.stringify(event) + '\n'), signal } = {}) {
  const log = event => { try { onEvent(event) } catch { /* Diagnostics cannot change admission. */ } }
  let pool, server, closePromise, stopping = false, started = false, phase = 'config_invalid'
  const sockets = new Set()
  function close() {
    if (closePromise) {
      // Also close a listener whose asynchronous bind completed after abort.
      if (server?.listening) { server.close(() => {}); server.closeAllConnections(); for (const socket of sockets) socket.destroy() }
      return closePromise
    }
    stopping = true
    signal?.removeEventListener('abort', onAbort)
    closePromise = (async () => {
      let timer
      const drain = (async () => {
        const stopped = new Promise(resolve => {
          if (!server) { resolve(); return }
          server.close(() => resolve())
          server.closeAllConnections()
          for (const socket of sockets) socket.destroy()
        })
        await Promise.all([stopped, pool?.end()])
        return true
      })().catch(() => false)
      try { return await Promise.race([drain, new Promise(resolve => { timer = setTimeout(() => resolve(false), SHUTDOWN_MS) })]) }
      finally { clearTimeout(timer) }
    })()
    return closePromise
  }
  function onAbort() { void close() }
  const running = () => { if (stopping || signal?.aborted) throw failure('startup_cancelled') }
  signal?.addEventListener('abort', onAbort, { once: true })
  try {
    running()
    if (env.SUB2API_EGRESS_ADMISSION_REQUIRED !== 'true' || env.SUB2API_EGRESS_TEXT_ONLY !== 'true') throw failure('config_invalid')
    const manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(file(env[PREFIX + 'MANIFEST_FILE'], 256 * 1024)))
    // This CLI has no authenticated intent transport yet. Never announce a
    // protected scope ready and then reject every request downstream.
    if (manifest?.intentRequired === true) throw failure('config_invalid')
    const evidence = file(env[PREFIX + 'EVIDENCE_FILE'], 4 * 1024 * 1024)
    if (digest(evidence) !== manifest?.policyEvidenceSha256) throw failure('config_invalid')
    // Validate the complete immutable manifest before constructing any pool.
    createSupplierAttemptAdmission({ pool: { connect() {} }, manifest })
    const origin = required(env.SUB2API_EGRESS_SUPPLIER_ORIGIN)
    const models = JSON.parse(required(env.SUB2API_EGRESS_ALLOWED_MODELS))
    const quotedModels = new Set(manifest.quotes.filter(quote => quote.supplierOrigin === origin).map(quote => quote.modelId))
    if (!Array.isArray(models) || models.length !== 2 || new Set(models).size !== 2 || quotedModels.size !== 2 || models.some(model => !quotedModels.has(model))) throw failure('config_invalid')
    const options = databaseOptions(env, manifest)
    const portText = env.SUB2API_EGRESS_PORT ?? '8099'
    if (!/^(0|[1-9][0-9]{0,4})$/.test(portText)) throw failure('config_invalid')
    const port = Number(portText)
    if (port > 65535 || (port === 0 && manifest.environment !== 'test')) throw failure('config_invalid')
    const host = required(env.SUB2API_EGRESS_HOST ?? '127.0.0.1')
    const tls = { cert: file(env.SUB2API_EGRESS_TLS_CERT_FILE, 1024 * 1024), key: file(env.SUB2API_EGRESS_TLS_KEY_FILE, 1024 * 1024) }
    const ca = env.SUB2API_EGRESS_CA_FILE === undefined ? undefined : file(env.SUB2API_EGRESS_CA_FILE, 1024 * 1024)
    const migrations = migrationFiles.map(filename => ({ filename, checksum: digest(readFileSync(new URL('../../drizzle/' + filename, import.meta.url))) }))
    pool = createPool(options)
    pool.on('error', () => {
      log({ event: 'supplier_admission_gate_failed', code: 'supplier_admission_database_unavailable' })
      void close()
    })
    const admission = createSupplierAttemptAdmission({ pool, manifest })
    server = createEgressGate({ supplierOrigin: origin, textOnly: 'true', allowedModels: JSON.stringify(models),
      admissionRequired: 'true', admission, tls, ca, maxBodyBytes: env.SUB2API_EGRESS_MAX_BODY_BYTES,
      timeoutMs: env.SUB2API_EGRESS_TIMEOUT_MS, onEvent: log })
    server.on('error', () => {
      if (started) log({ event: 'supplier_admission_gate_failed', code: 'supplier_admission_listener_failed' })
      void close()
    })
    server.on('connection', socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)) })
    phase = 'readiness_failed'
    const client = await pool.connect()
    try {
      for (const migration of migrations) {
        const result = await client.query('SELECT checksum FROM _ai_gateway_migrations WHERE filename=$1', [migration.filename])
        if (result.rows.length !== 1 || result.rows[0].checksum !== migration.checksum) throw failure('readiness_failed')
      }
    } finally { client.release() }
    running()
    await admission.assertReady()
    running()
    phase = 'listener_failed'
    await new Promise((resolve, reject) => {
      const aborted = () => { cleanup(); reject(failure('startup_cancelled')) }
      const errored = () => { cleanup(); reject(failure('listener_failed')) }
      const cleanup = () => { server.removeListener('error', errored); signal?.removeEventListener('abort', aborted) }
      server.once('error', errored)
      signal?.addEventListener('abort', aborted, { once: true })
      server.listen(port, host, () => {
        cleanup()
        if (stopping || signal?.aborted) { void close(); reject(failure('startup_cancelled')); return }
        resolve()
      })
    })
    running()
    started = true
    log({ event: 'supplier_admission_gate_ready', port: server.address().port })
    return Object.freeze({ server, close })
  } catch {
    await close()
    throw failure(signal?.aborted ? 'startup_cancelled' : phase)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const controller = new AbortController()
  let runtime, stopping = false, deadline, exitStatus = 0
  const stop = () => {
    if (stopping) return
    stopping = true
    deadline = setTimeout(() => { process.stderr.write('supplier_admission_shutdown_timeout\n'); process.exit(1) }, SHUTDOWN_MS)
    controller.abort()
    if (runtime) void runtime.close().then(ok => { clearTimeout(deadline); process.exit(ok ? exitStatus : 1) })
  }
  for (const name of ['SIGINT', 'SIGTERM']) process.once(name, stop)
  try {
    runtime = await startSupplierAdmissionGate(process.env, { signal: controller.signal, onEvent(event) {
      process.stdout.write(JSON.stringify(event) + '\n')
      if (event.event === 'supplier_admission_gate_failed') { exitStatus = 1; stop() }
    } })
    if (stopping) { const ok = await runtime.close(); clearTimeout(deadline); process.exit(ok ? exitStatus : 1) }
  } catch (error) {
    clearTimeout(deadline)
    process.stderr.write(`${error.message}\n`)
    process.exit(stopping ? exitStatus : 1)
  }
}
