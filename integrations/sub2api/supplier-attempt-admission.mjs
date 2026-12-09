import { createHash } from 'node:crypto'

const MAX_MICRO_USD = 9223372036854775807n
const HASH = /^[a-f0-9]{64}$/
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const PATH = '/v1/chat/completions'
const manifestKeys = new Set(['scopeId', 'deploymentId', 'environment', 'capMicroUsd', 'policyEvidenceRef', 'policyEvidenceSha256', 'quotes', 'intentRequired'])
const quoteKeys = new Set(['supplierOrigin', 'credentialSha256', 'modelId', 'upperBoundMicroUsd'])
export class SupplierAttemptAdmissionError extends Error {
  constructor(code) { super(code); this.code = code }
}
const fail = code => { throw new SupplierAttemptAdmissionError(`supplier_attempt_${code}`) }
function identity(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 256 && value === value.trim() &&
    value.isWellFormed() && !/[\p{Cc}\p{Cf}]/u.test(value)
}
function amount(value) {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,18}$/.test(value)) fail('config_invalid')
  const result = BigInt(value)
  if (result > MAX_MICRO_USD) fail('config_invalid')
  return result
}
function origin(value) {
  try { const url = new URL(value); return typeof value === 'string' && url.protocol === 'https:' && url.origin === value && !url.username && !url.password }
  catch { return false }
}
function model(value) {
  return identity(value) && !/[\s*?]/u.test(value) && !['auto', 'gateway/auto', 'openrouter/auto'].includes(value.toLowerCase()) && !/:(floor|nitro)$/i.test(value)
}
const tuple = quote => JSON.stringify([quote.supplierOrigin, quote.credentialSha256, quote.modelId])
function snapshot(manifest) {
  if (!manifest || !identity(manifest.scopeId) || !identity(manifest.deploymentId) || !['test', 'live'].includes(manifest.environment) ||
      !identity(manifest.policyEvidenceRef) || typeof manifest.policyEvidenceSha256 !== 'string' || !HASH.test(manifest.policyEvidenceSha256)) fail('config_invalid')
  if (Object.keys(manifest).some(key => !manifestKeys.has(key))) fail('config_invalid')
  if (manifest.intentRequired !== undefined && manifest.intentRequired !== true) fail('config_invalid')
  const cap = amount(manifest.capMicroUsd)
  if (!Array.isArray(manifest.quotes) || manifest.quotes.length < 2 || manifest.quotes.length > 256) fail('config_invalid')
  const quotes = manifest.quotes.map(quote => {
    if (!quote || !origin(quote.supplierOrigin) || typeof quote.credentialSha256 !== 'string' || !HASH.test(quote.credentialSha256) || !model(quote.modelId)) fail('config_invalid')
    if (Object.keys(quote).some(key => !quoteKeys.has(key))) fail('config_invalid')
    if (amount(quote.upperBoundMicroUsd) > cap) fail('config_invalid')
    return Object.freeze({ supplierOrigin: quote.supplierOrigin, credentialSha256: quote.credentialSha256, modelId: quote.modelId, upperBoundMicroUsd: quote.upperBoundMicroUsd })
  }).sort((a, b) => tuple(a) < tuple(b) ? -1 : tuple(a) > tuple(b) ? 1 : 0)
  if (new Set(quotes.map(tuple)).size !== quotes.length || new Set(quotes.map(quote => quote.modelId)).size !== 2) fail('config_invalid')
  return Object.freeze({ version: manifest.intentRequired ? 2 : 1, ...(manifest.intentRequired ? { intentRequired: true } : {}), currency: 'USD', unit: 'microUSD', scopeId: manifest.scopeId,
    deploymentId: manifest.deploymentId, environment: manifest.environment, capMicroUsd: manifest.capMicroUsd,
    policyEvidenceRef: manifest.policyEvidenceRef, policyEvidenceSha256: manifest.policyEvidenceSha256, quotes: Object.freeze(quotes) })
}
function binding(input) {
  if (!input || typeof input.attemptId !== 'string' || !UUID.test(input.attemptId) || !origin(input.supplierOrigin) || input.path !== PATH ||
      typeof input.bodySha256 !== 'string' || !HASH.test(input.bodySha256) || !model(input.modelId) ||
      typeof input.credentialSha256 !== 'string' || !HASH.test(input.credentialSha256)) fail('input_invalid')
  return Object.freeze({ attemptId: input.attemptId, supplierOrigin: input.supplierOrigin, path: input.path,
    bodySha256: input.bodySha256, modelId: input.modelId, credentialSha256: input.credentialSha256 })
}
const aborted = signal => { if (signal?.aborted) fail('aborted') }

/** Formal supplier-attempt admission only. No default database, provisioning,
 * monetary estimate, native customer receipt, expiry, settlement or release. */
export function createSupplierAttemptAdmission({ pool, manifest } = {}) {
  if (!pool || typeof pool.connect !== 'function') fail('config_invalid')
  const config = snapshot(manifest)
  const manifestSha256 = createHash('sha256').update(JSON.stringify(config)).digest('hex')
  const quotes = new Map(config.quotes.map(quote => [tuple(quote), quote]))
  const protectedScope = config.intentRequired === true
  const intentIssuerId = `${config.deploymentId}:${config.environment}`
  async function transaction(work, signal, begin = protectedScope ? 'BEGIN ISOLATION LEVEL READ COMMITTED' : 'BEGIN') {
    aborted(signal)
    const client = await pool.connect()
    let commitStarted = false, committed = false, poisoned
    try {
      aborted(signal)
      await client.query(begin)
      const result = await work(client)
      aborted(signal)
      commitStarted = true
      await client.query('COMMIT')
      committed = true
      return result
    } catch (error) {
      if (!commitStarted) {
        try { await client.query('ROLLBACK') } catch { poisoned = new Error('Supplier admission rollback failed') }
      }
      throw error
    } finally {
      // An uncertain COMMIT must never produce a fresh permit or return its
      // connection to the reusable pool. Do not compensate a possible commit.
      client.release(commitStarted && !committed ? new Error('Supplier admission commit uncertain') : poisoned)
    }
  }
  function checkScope(row, conflictCode = 'policy_drift') {
    if (!row || row.scope_id !== config.scopeId || row.deployment_id !== config.deploymentId || row.environment !== config.environment ||
        row.cap_micro_usd !== config.capMicroUsd || row.policy_evidence_ref !== config.policyEvidenceRef ||
        row.policy_evidence_sha256 !== config.policyEvidenceSha256 || row.manifest_sha256 !== manifestSha256 || row.protocol_version !== (protectedScope ? 2 : 1) || row.intent_required !== protectedScope) fail(conflictCode)
  }
  const intentColumns = ['intent_id', 'issuer_id', 'request_id', 'generation_id', 'user_id', 'workspace_id', 'api_key_id',
    'native_instance_id', 'native_environment', 'native_user_id', 'native_key_id', 'body_sha256', 'model_id', 'policy_sha256']
  const intentKeys = ['intentId', 'issuerId', 'requestId', 'generationId', 'userId', 'workspaceId', 'apiKeyId',
    'nativeInstanceId', 'nativeEnvironment', 'nativeUserId', 'nativeKeyId', 'bodySha256', 'modelId', 'policySha256']
  function requireProtocol() { if (!protectedScope) fail('intent_protocol_required') }
  function intentIdentifier(input) {
    requireProtocol()
    if (!input || typeof input.intentId !== 'string' || !UUID.test(input.intentId)) fail('intent_invalid')
    return input.intentId
  }
  function intentBinding(input) {
    intentIdentifier(input)
    if (Object.keys(input).some(key => !intentKeys.includes(key)) || input.issuerId !== intentIssuerId ||
        !['requestId', 'generationId', 'userId', 'apiKeyId', 'nativeInstanceId'].every(key => identity(input[key])) ||
        !['nativeUserId','nativeKeyId'].every(key => typeof input[key] === 'string' && /^[1-9][0-9]{0,18}$/.test(input[key])) ||
        !(input.workspaceId === null || identity(input.workspaceId)) || input.nativeEnvironment !== config.environment ||
        typeof input.bodySha256 !== 'string' || !HASH.test(input.bodySha256) || input.policySha256 !== manifestSha256 ||
        !config.quotes.some(quote => quote.modelId === input.modelId)) fail('intent_invalid')
    return Object.freeze(Object.fromEntries(intentKeys.map(key => [key, input[key]])))
  }
  async function lockScope(client) {
    const { rows } = await client.query('SELECT * FROM supplier_attempt_scope WHERE scope_id=$1 FOR UPDATE', [config.scopeId])
    if (!rows[0]) fail('scope_missing')
    checkScope(rows[0])
    return rows[0]
  }
  async function lockIntent(client, intentId) {
    const { rows } = await client.query('SELECT * FROM supplier_dispatch_intent WHERE intent_id=$1 FOR UPDATE', [intentId])
    const row = rows[0]
    if (!row) fail('intent_missing')
    if (row.scope_id !== config.scopeId || row.issuer_id !== intentIssuerId || row.policy_sha256 !== manifestSha256 || row.native_environment !== config.environment) fail('intent_conflict')
    return row
  }
  function proof(row) {
    const count = row.sealed_claim_count
    if (!['OPEN', 'SEALED'].includes(row.state) || (row.state === 'SEALED' && (typeof count !== 'string' || !/^(0|[1-9][0-9]*)$/.test(count) || !row.sealed_at)) ||
        (row.state === 'OPEN' && (count !== null || row.sealed_at !== null))) fail('intent_conflict')
    return Object.freeze({ scopeId: config.scopeId, protocolVersion: 2,
      ...Object.fromEntries(intentKeys.map((key, index) => [key, row[intentColumns[index]]])),
      state: row.state, sealedClaimCount: count, sealedAt: row.sealed_at instanceof Date ? row.sealed_at.toISOString() : row.sealed_at,
      zeroDispatch: row.state === 'SEALED' && count === '0' })
  }
  return Object.freeze({
    manifestSha256,
    intentIssuerId: protectedScope ? intentIssuerId : null,
    async provisionIntent(input) {
      const request = intentBinding(input)
      return transaction(async client => {
        const scope = await lockScope(client)
        const { rows } = await client.query(`SELECT * FROM supplier_dispatch_intent
          WHERE intent_id=$1 OR (issuer_id=$2 AND (request_id=$3 OR generation_id=$4)) FOR UPDATE`,
        [request.intentId, request.issuerId, request.requestId, request.generationId])
        if (rows.length) {
          if (rows.length !== 1 || rows[0].scope_id !== config.scopeId || intentKeys.some((key, index) => rows[0][intentColumns[index]] !== request[key])) fail('intent_conflict')
          return { intentId: request.intentId, created: false }
        }
        if (scope.status !== 'active') fail('halted')
        const inserted = await client.query(`INSERT INTO supplier_dispatch_intent
          (${intentColumns.join(',')},scope_id) VALUES (${intentColumns.map((_, index) => `$${index + 1}`).join(',')},$15)
          ON CONFLICT DO NOTHING RETURNING intent_id`, [...intentKeys.map(key => request[key]), config.scopeId])
        if (inserted.rowCount !== 1) fail('intent_conflict')
        return { intentId: request.intentId, created: true }
      })
    },
    async sealIntent(input) {
      const intentId = intentIdentifier(input)
      return transaction(async client => {
        await lockScope(client)
        const row = await lockIntent(client, intentId)
        if (row.state === 'SEALED') return proof(row)
        if (row.state !== 'OPEN') fail('intent_conflict')
        const counted = await client.query('SELECT count(*)::text AS count FROM supplier_attempt_reservation WHERE scope_id=$1 AND intent_id=$2', [config.scopeId, intentId])
        const { rows } = await client.query(`UPDATE supplier_dispatch_intent SET state='SEALED',sealed_claim_count=$3,sealed_at=now()
          WHERE intent_id=$1 AND scope_id=$2 AND state='OPEN' RETURNING *`, [intentId, config.scopeId, counted.rows[0].count])
        if (rows.length !== 1) fail('intent_conflict')
        return proof(rows[0])
      })
    },
    async readIntentProof(input) {
      const intentId = intentIdentifier(input)
      // Locking serializes a proof read with seal/claim; it does not release money.
      return transaction(async client => { await lockScope(client); return proof(await lockIntent(client, intentId)) })
    },
    async assertReady() {
      return transaction(async client => {
        const { rows } = await client.query('SELECT * FROM supplier_attempt_scope WHERE scope_id=$1', [config.scopeId])
        if (!rows[0]) fail('scope_missing')
        checkScope(rows[0])
        if (rows[0].status !== 'active') fail('halted')
        const reserved = rows[0].reserved_micro_usd
        if (typeof reserved !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(reserved) || BigInt(reserved) > BigInt(config.capMicroUsd)) fail('policy_drift')
        await client.query(`SELECT attempt_id,scope_id,supplier_origin,credential_sha256,model_id,request_path,body_sha256,
          upper_bound_micro_usd,policy_evidence_ref,policy_evidence_sha256,manifest_sha256,state,claimed_at
          FROM supplier_attempt_reservation LIMIT 0`)
        if (protectedScope) await client.query('SELECT intent_id FROM supplier_dispatch_intent LIMIT 0')
        return { scopeId: config.scopeId, manifestSha256, capMicroUsd: config.capMicroUsd, reservedMicroUsd: reserved, status: 'active' }
      }, undefined, 'BEGIN READ ONLY')
    },
    async provisionScope() {
      return transaction(async client => {
        await client.query(`INSERT INTO supplier_attempt_scope
          (scope_id,deployment_id,environment,cap_micro_usd,policy_evidence_ref,policy_evidence_sha256,manifest_sha256,protocol_version,intent_required)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,
        [config.scopeId, config.deploymentId, config.environment, config.capMicroUsd, config.policyEvidenceRef, config.policyEvidenceSha256, manifestSha256, protectedScope ? 2 : 1, protectedScope])
        const { rows } = await client.query(`SELECT * FROM supplier_attempt_scope WHERE deployment_id=$1 AND environment=$2 FOR UPDATE`, [config.deploymentId, config.environment])
        checkScope(rows[0], 'scope_conflict')
        return { scopeId: config.scopeId, manifestSha256, capMicroUsd: rows[0].cap_micro_usd, reservedMicroUsd: rows[0].reserved_micro_usd, status: rows[0].status }
      })
    },
    async admitDispatch(input) {
      const base = binding(input)
      if (protectedScope && (typeof input.intentId !== 'string' || !UUID.test(input.intentId))) fail('intent_required')
      if (!protectedScope && input.intentId !== undefined) fail('intent_protocol_required')
      const request = protectedScope ? Object.freeze({ ...base, intentId: input.intentId }) : base
      const quote = quotes.get(tuple(request))
      if (!quote) fail('quote_denied')
      return transaction(async client => {
        const { rows: scopes } = await client.query(`SELECT * FROM supplier_attempt_scope WHERE scope_id=$1 FOR UPDATE`, [config.scopeId])
        if (!scopes[0]) fail('scope_missing')
        checkScope(scopes[0])
        aborted(input.signal)
        let intent
        if (protectedScope) {
          intent = await lockIntent(client, request.intentId)
          if (intent.body_sha256 !== request.bodySha256 || intent.model_id !== request.modelId) fail('intent_conflict')
        }
        const { rows: existing } = await client.query(`SELECT * FROM supplier_attempt_reservation WHERE attempt_id=$1`, [request.attemptId])
        if (existing[0]) {
          const row = existing[0]
          if ((row.intent_id ?? null) !== (request.intentId ?? null) || row.scope_id !== config.scopeId || row.manifest_sha256 !== manifestSha256 || row.supplier_origin !== request.supplierOrigin ||
              row.credential_sha256 !== request.credentialSha256 || row.model_id !== request.modelId || row.request_path !== request.path ||
              row.body_sha256 !== request.bodySha256 || row.upper_bound_micro_usd !== quote.upperBoundMicroUsd ||
              row.policy_evidence_ref !== config.policyEvidenceRef || row.policy_evidence_sha256 !== config.policyEvidenceSha256) fail('replay_conflict')
          return { ...request, fresh: false }
        }
        if (intent && intent.state !== 'OPEN') fail('intent_sealed')
        if (scopes[0].status !== 'active') fail('halted')
        if (BigInt(scopes[0].reserved_micro_usd) + BigInt(quote.upperBoundMicroUsd) > BigInt(config.capMicroUsd)) fail('budget_exceeded')
        const inserted = await client.query(`INSERT INTO supplier_attempt_reservation
          (attempt_id,scope_id,supplier_origin,credential_sha256,model_id,request_path,body_sha256,upper_bound_micro_usd,policy_evidence_ref,policy_evidence_sha256,manifest_sha256,intent_id)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (attempt_id) DO NOTHING RETURNING attempt_id`,
        [request.attemptId, config.scopeId, request.supplierOrigin, request.credentialSha256, request.modelId, request.path,
          request.bodySha256, quote.upperBoundMicroUsd, config.policyEvidenceRef, config.policyEvidenceSha256, manifestSha256, request.intentId ?? null])
        if (inserted.rowCount !== 1) fail('replay_conflict')
        const updated = await client.query(`UPDATE supplier_attempt_scope SET reserved_micro_usd=reserved_micro_usd+$1,updated_at=now()
          WHERE scope_id=$2 AND status='active' AND reserved_micro_usd+$1<=cap_micro_usd AND manifest_sha256=$3 RETURNING scope_id`,
        [quote.upperBoundMicroUsd, config.scopeId, manifestSha256])
        if (updated.rowCount !== 1) fail('budget_exceeded')
        return { ...request, fresh: true }
      }, input.signal)
    },
  })
}
