import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { test } from 'node:test'
import { signIntentEnvelope, verifyIntentEnvelope } from './intent-carrier.mjs'

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const base = { intentId: '12345678-1234-4234-8234-123456789012', requestId: '22345678-1234-4234-8234-123456789012', generationId: '32345678-1234-4234-8234-123456789012', modelId: 'fixture-a', bodySha256: 'a'.repeat(64), issuer: 'wheelrouter:test', nonce: 'AAAAAAAAAAAAAAAAAAAAAA' }
test('signs and verifies a bound envelope', () => { const token = signIntentEnvelope({ privateKey, payload: base, now: 100, ttlSeconds: 30 }); assert.deepEqual(verifyIntentEnvelope({ publicKey, token, now: 101, expectedIssuer: base.issuer, seenNonces: new Set() }), { ...base, iat: 100, exp: 130 }) })
test('rejects replay and malformed bindings', () => { const token = signIntentEnvelope({ privateKey, payload: base, now: 100 }); const seen = new Set(); verifyIntentEnvelope({ publicKey, token, now: 101, expectedIssuer: base.issuer, seenNonces: seen }); assert.throws(() => verifyIntentEnvelope({ publicKey, token, now: 101, expectedIssuer: base.issuer, seenNonces: seen }), /replay/); assert.throws(() => verifyIntentEnvelope({ publicKey, token: `${token}x`, now: 101, expectedIssuer: base.issuer, seenNonces: new Set() }), /signature|format/) })
test('rejects expiry, excessive ttl and body/model changes', () => { assert.throws(() => signIntentEnvelope({ privateKey, payload: base, now: 100, ttlSeconds: 121 }), /config/); const token = signIntentEnvelope({ privateKey, payload: base, now: 100 }); assert.throws(() => verifyIntentEnvelope({ publicKey, token, now: 131, expectedIssuer: base.issuer, seenNonces: new Set() }), /expired/); const changed = { ...base, modelId: 'fixture-b' }; const changedToken = signIntentEnvelope({ privateKey, payload: changed, now: 100 }); assert.notDeepEqual(verifyIntentEnvelope({ publicKey, token: changedToken, now: 101, expectedIssuer: base.issuer, seenNonces: new Set() }), base) })
test('rejects extra fields, wrong key and invalid IDs', () => { const token = signIntentEnvelope({ privateKey, payload: base, now: 100 }); assert.throws(() => signIntentEnvelope({ privateKey, payload: { ...base, extra: 'x' }, now: 100 }), /fields/); const other = generateKeyPairSync('ed25519').publicKey; assert.throws(() => verifyIntentEnvelope({ publicKey: other, token, now: 101, expectedIssuer: base.issuer, seenNonces: new Set() }), /signature/); assert.throws(() => signIntentEnvelope({ privateKey, payload: { ...base, intentId: 'bad' }, now: 100 }), /id/) })
test('verification requires trusted issuer and a nonce store', () => {
  const token = signIntentEnvelope({ privateKey, payload: base, now: 100 })
  assert.throws(() => verifyIntentEnvelope({ publicKey, token, now: 101, seenNonces: new Set() }), /config|issuer/)
  assert.throws(() => verifyIntentEnvelope({ publicKey, token, now: 101, expectedIssuer: base.issuer }), /nonce_store/)
  assert.throws(() => verifyIntentEnvelope({ publicKey, token, now: 101, expectedIssuer: 'other', seenNonces: new Set() }), /issuer/)
})
test('Ed25519 is mandatory even when another algorithm can sign and verify', () => {
  const ec = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  assert.throws(() => signIntentEnvelope({ privateKey: ec.privateKey, payload: base, now: 100 }), /key/)
})
test('signed issuance time prevents future tokens and ttl policy expansion', () => {
  const token = signIntentEnvelope({ privateKey, payload: base, now: 100, ttlSeconds: 120 })
  assert.throws(() => verifyIntentEnvelope({ publicKey, token, now: 99, expectedIssuer: base.issuer, seenNonces: new Set() }), /expired/)
  assert.throws(() => verifyIntentEnvelope({ publicKey, token, now: 219, maxTtl: 30, expectedIssuer: base.issuer, seenNonces: new Set() }), /expired/)
})
test('equivalent padded base64 representations are rejected', () => {
  const token = signIntentEnvelope({ privateKey, payload: base, now: 100 })
  const [body, signature] = token.split('.')
  assert.throws(() => verifyIntentEnvelope({ publicKey, token: `${body}=.${signature}`, now: 101, expectedIssuer: base.issuer, seenNonces: new Set() }), /format/)
})

const options = (token, seenNonces = new Set()) => ({ publicKey, token, now: 101, expectedIssuer: base.issuer, seenNonces })
const signedText = text => `${Buffer.from(text).toString('base64url')}.${sign(null, Buffer.from(text), privateKey).toString('base64url')}`
test('valid signatures cannot authorize noncanonical or duplicate-key JSON', () => {
  const envelope = { ...base, iat: 100, exp: 130 }
  const token = signIntentEnvelope({ privateKey, payload: base, now: 100 })
  const canonical = Buffer.from(token.split('.')[0], 'base64url').toString()
  for (const text of [JSON.stringify(envelope), ` ${canonical}`, canonical.replace('"exp":130', '"exp":130,"exp":130')]) {
    assert.throws(() => verifyIntentEnvelope(options(signedText(text))), /format/)
  }
})
test('every signed binding rejects tampering without consuming the nonce', () => {
  const token = signIntentEnvelope({ privateKey, payload: base, now: 100 })
  const [encoded, signature] = token.split('.')
  const original = JSON.parse(Buffer.from(encoded, 'base64url'))
  for (const patch of [{ intentId: base.requestId }, { requestId: base.generationId }, { generationId: base.intentId },
    { modelId: 'fixture-b' }, { bodySha256: 'b'.repeat(64) }, { issuer: 'other' }, { exp: 129 }, { iat: 99 }, { nonce: 'AQEBAQEBAQEBAQEBAQEBAQ' }]) {
    const store = new Set()
    const text = JSON.stringify({ ...original, ...patch })
    const altered = `${Buffer.from(text).toString('base64url')}.${signature}`
    assert.throws(() => verifyIntentEnvelope(options(altered, store)), /signature|issuer/)
    assert.equal(store.size, 0)
    assert.equal(verifyIntentEnvelope(options(token, store)).intentId, base.intentId)
  }
})
test('nonce replay is shared across distinct intents from the same issuer', () => {
  const store = new Set()
  const first = signIntentEnvelope({ privateKey, payload: base, now: 100 })
  const second = signIntentEnvelope({ privateKey, payload: { ...base, intentId: base.generationId }, now: 100 })
  verifyIntentEnvelope(options(first, store))
  assert.throws(() => verifyIntentEnvelope(options(second, store)), /replay/)
})
test('invalid nonce, field types, invisible models and injected timestamps fail signing', () => {
  for (const patch of [{ nonce: null }, { nonce: 'short' }, { intentId: [base.intentId] }, { modelId: 'gateway/auto' },
    { modelId: 'fixture-a:nitro' }, { modelId: 'fixture-a\u200b' }, { bodySha256: ['a'.repeat(64)] }, { issuer: ' padded ' }, { exp: 130 }, { iat: 100 }]) {
    assert.throws(() => signIntentEnvelope({ privateKey, payload: { ...base, ...patch }, now: 100 }), /intent_carrier_/)
  }
})
test('verification rejects other key algorithms, wrong key types, and malformed encodings', () => {
  const token = signIntentEnvelope({ privateKey, payload: base, now: 100 })
  assert.throws(() => verifyIntentEnvelope({ ...options(token), publicKey: privateKey }), /key/)
  assert.throws(() => verifyIntentEnvelope({ ...options(token), publicKey: generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).publicKey }), /key/)
  for (const invalid of ['', token + '.', token.replace('.', '=.'), 'a'.repeat(4097), token.split('.')[0] + '.AA']) {
    assert.throws(() => verifyIntentEnvelope(options(invalid)), /format/)
  }
})
test('TTL checks include the exact expiry and reject invalid clock configuration', () => {
  const token = signIntentEnvelope({ privateKey, payload: base, now: 100, ttlSeconds: 1 })
  assert.equal(verifyIntentEnvelope({ ...options(token), now: 100 }).iat, 100)
  assert.throws(() => verifyIntentEnvelope(options(token)), /expired/)
  for (const now of [-1, 1.5, NaN, Infinity]) assert.throws(() => verifyIntentEnvelope({ ...options(token), now }), /config/)
})
test('generated nonces are canonical 128-bit values and ordering does not change signed bytes', () => {
  const { nonce, ...withoutNonce } = base
  const generated = verifyIntentEnvelope(options(signIntentEnvelope({ privateKey, payload: withoutNonce, now: 100 })))
  assert.equal(Buffer.from(generated.nonce, 'base64url').length, 16)
  const reverse = Object.fromEntries(Object.entries(base).reverse())
  assert.equal(signIntentEnvelope({ privateKey, payload: reverse, now: 100 }), signIntentEnvelope({ privateKey, payload: base, now: 100 }))
})
