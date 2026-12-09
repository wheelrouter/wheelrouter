import { createHash, createPrivateKey, createPublicKey, KeyObject, randomBytes, sign, verify } from 'node:crypto'

const fields = ['intentId', 'requestId', 'generationId', 'modelId', 'bodySha256', 'issuer', 'iat', 'exp', 'nonce']
const inputFields = fields.filter(name => name !== 'iat' && name !== 'exp')
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const HASH = /^[a-f0-9]{64}$/
const fail = code => { throw new Error(`intent_carrier_${code}`) }
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max && value === value.trim() &&
  value.isWellFormed() && !/[\p{Cc}\p{Cf}]/u.test(value)
function canonical(payload) {
  return JSON.stringify(Object.fromEntries([...fields].sort().map(key => [key, payload[key]])))
}
function keyOf(value, type) {
  try {
    const key = value instanceof KeyObject ? value : type === 'private' ? createPrivateKey(value) : createPublicKey(value)
    if (key.type !== type || key.asymmetricKeyType !== 'ed25519') fail('key')
    return key
  } catch { fail('key') }
}
function timeConfig(now, ttl) {
  if (!Number.isSafeInteger(now) || now < 0 || !Number.isSafeInteger(ttl) || ttl < 1 || ttl > 120) fail('config')
}
function validate(payload, now, maxTtl) {
  if (!record(payload) || Object.keys(payload).length !== fields.length || fields.some(key => !Object.hasOwn(payload, key))) fail('fields')
  if (!['intentId', 'requestId', 'generationId'].every(key => typeof payload[key] === 'string' && UUID.test(payload[key]))) fail('id')
  if (!text(payload.modelId, 256) || /[\s*?]/u.test(payload.modelId) || /^(?:gateway\/|openrouter\/)?auto$/i.test(payload.modelId) || /:(floor|nitro)$/i.test(payload.modelId)) fail('model')
  if (typeof payload.bodySha256 !== 'string' || !HASH.test(payload.bodySha256)) fail('body')
  if (!text(payload.issuer, 512)) fail('issuer')
  if (typeof payload.nonce !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(payload.nonce) || Buffer.from(payload.nonce, 'base64url').toString('base64url') !== payload.nonce) fail('nonce')
  if (!Number.isSafeInteger(payload.iat) || payload.iat < 0 || !Number.isSafeInteger(payload.exp) || payload.exp <= payload.iat ||
      payload.exp - payload.iat > maxTtl || payload.iat > now || payload.exp <= now) fail('expired')
}

/** Isolated protocol only: no HTTP, configuration loading or intent accounting.
 * Nonces are 128-bit canonical base64url values; omitted signing nonces are random.
 * Private keys and supplied payloads are never logged or included in errors. */
export function signIntentEnvelope({ privateKey, payload, now = Math.floor(Date.now() / 1000), ttlSeconds = 30 } = {}) {
  timeConfig(now, ttlSeconds)
  const key = keyOf(privateKey, 'private')
  if (!record(payload) || Object.keys(payload).some(name => !inputFields.includes(name))) fail('fields')
  const complete = { ...payload, iat: now, exp: now + ttlSeconds, nonce: Object.hasOwn(payload, 'nonce') ? payload.nonce : randomBytes(16).toString('base64url') }
  validate(complete, now, ttlSeconds)
  const body = Buffer.from(canonical(complete))
  return `${body.toString('base64url')}.${sign(null, body, key).toString('base64url')}`
}

/** A required caller-owned Set enforces replay rejection within this synchronous
 * verifier/process only. It is intentionally not a durable/cross-process store.
 * Never clear it while its tokens can remain valid; production needs an atomic
 * persistent nonce claim plus an explicit retry protocol before integration.
 * A repeated native attempt cannot reuse a consumed carrier nonce. */
export function verifyIntentEnvelope({ publicKey, token, expectedIssuer, now = Math.floor(Date.now() / 1000), maxTtl = 120, seenNonces } = {}) {
  timeConfig(now, maxTtl)
  if (!text(expectedIssuer, 512)) fail('issuer')
  if (!(seenNonces instanceof Set)) fail('nonce_store')
  const key = keyOf(publicKey, 'public')
  if (typeof token !== 'string' || token.length > 4096 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) fail('format')
  const [encoded, encodedSignature] = token.split('.')
  const body = Buffer.from(encoded, 'base64url'), signature = Buffer.from(encodedSignature, 'base64url')
  if (body.toString('base64url') !== encoded || signature.length !== 64 || signature.toString('base64url') !== encodedSignature) fail('format')
  let payload
  try { payload = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(body)) } catch { fail('format') }
  validate(payload, now, maxTtl)
  if (canonical(payload) !== body.toString('utf8')) fail('format')
  if (payload.issuer !== expectedIssuer) fail('issuer')
  if (!verify(null, body, key, signature)) fail('signature')
  const nonceKey = createHash('sha256').update(JSON.stringify([payload.issuer, payload.nonce])).digest('hex')
  // Built-in Set methods avoid caller method overrides weakening this local check.
  if (Set.prototype.has.call(seenNonces, nonceKey)) fail('replay')
  Set.prototype.add.call(seenNonces, nonceKey)
  return Object.freeze({ ...payload })
}
