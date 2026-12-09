import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createEgressTextPolicy, EgressTextPolicyError } from './egress-text-policy.mjs'
const configuration = { enabled: 'true', allowedModels: '["fixture-a","fixture-b"]' }
const policy = createEgressTextPolicy(configuration)
const valid = { model: 'fixture-a', messages: [{ role: 'user', content: 'hello' }], max_tokens: 768 }
const normalize = body => JSON.parse(policy(Buffer.from(JSON.stringify(body))))

test('validates every supplied configuration and requires exactly two distinct concrete native models', () => {
  for (const models of [null, {}, [], ['one'], ['one', 'two', 'three'], ['one', 'one'], ['one', 2], ['', 'two'],
    [' one', 'two'], ['one\n', 'two'], ['one\u0000', 'two'], ['one\u0085', 'two'], ['one\u200b', 'two'],
    ['*', 'two'], ['one?', 'two'], ['AUTO', 'two'], ['GATEWAY/AUTO', 'two'], ['OPENROUTER/AUTO', 'two'],
    ['one:NITRO', 'two'], ['one:FLOOR', 'two'], ['x'.repeat(257), 'two'], ['one\ud800', 'two']]) {
    for (const enabled of ['true', 'false', undefined]) {
      assert.throws(() => createEgressTextPolicy({ enabled, allowedModels: JSON.stringify(models) }))
    }
  }
  for (const enabled of ['', 'TRUE', 'yes', true, false, 0, null]) {
    assert.throws(() => createEgressTextPolicy({ ...configuration, enabled }))
  }
  assert.throws(() => createEgressTextPolicy({ enabled: 'true' }))
  assert.equal(createEgressTextPolicy(), null)
  assert.equal(createEgressTextPolicy({ enabled: 'false' }), null)
  assert.equal(createEgressTextPolicy({ ...configuration, enabled: 'false' }), null)
})
test('accepts only exact configured native model identifiers', () => {
  for (const model of ['third', 'FIXTURE-A', 'fixture-a:nitro', 'openrouter/auto', null, '', ['fixture-a']]) {
    assert.throws(() => normalize({ ...valid, model }), error => error instanceof EgressTextPolicyError && error.status === 400 && error.code === 'egress_text_model_denied')
  }
  assert.equal(normalize({ ...valid, model: 'fixture-b' }).model, 'fixture-b')
})
test('requires exactly one explicit positive integer output cap no greater than 768', () => {
  for (const cap of [null, '768', 0, -1, 1.5, 769, Infinity]) assert.throws(() => normalize({ ...valid, max_tokens: cap }))
  const { max_tokens: _max, ...without } = valid
  assert.throws(() => normalize(without))
  assert.throws(() => normalize({ ...valid, max_completion_tokens: 768 }))
  assert.equal(normalize({ ...without, max_completion_tokens: 1 }).max_completion_tokens, 1)
})
test('counts UTF-8 bytes over all messages and enforces inclusive 32-message/16KiB limits', () => {
  assert.equal(normalize({ ...valid, messages: Array.from({ length: 32 }, () => ({ role: 'user', content: 'x' })) }).messages.length, 32)
  for (const count of [0, 33]) assert.throws(() => normalize({ ...valid, messages: Array.from({ length: count }, () => ({ role: 'user', content: 'x' })) }))
  for (const content of ['x'.repeat(16384), '你'.repeat(5461) + 'x', '😀'.repeat(4096)]) {
    assert.equal(normalize({ ...valid, messages: [{ role: 'system', content }] }).messages[0].content, content)
    assert.throws(() => normalize({ ...valid, messages: [{ role: 'user', content }, { role: 'assistant', content: 'x' }] }))
  }
  const escaped = JSON.stringify({ ...valid, messages: [{ role: 'user', content: '你'.repeat(5461) + 'x' }] }).replaceAll('你', '\\u4f60')
  assert.equal(JSON.parse(policy(Buffer.from(escaped))).messages[0].content.length, 5462)
  assert.throws(() => normalize({ ...valid, messages: [{ role: 'user', content: '\ud800' }] }))
})
test('rejects unknown fields, media, roles, context, routing and invalid sampling/result controls', () => {
  for (const patch of [
    { tools: [] }, { provider: {} }, { cache: false }, { previous_response_id: 'old' }, { models: ['fixture-a'] },
    { reasoning_effort: 'none' }, { attachments: [] }, { response_format: {} }, { plugins: [] },
    { messages: [{ role: 'developer', content: 'x' }] }, { messages: [{ role: ['user'], content: 'x' }] },
    { messages: [{ role: 'user', content: [{ type: 'text', text: 'x' }] }] },
    { messages: [{ role: 'user', content: 'x', name: 'hidden' }] },
    { n: 2 }, { n: '1' }, { stream: 1 }, { stream_options: null },
    { stream_options: { include_usage: true, extra: true } }, { stream_options: { include_usage: 1 } },
    { temperature: -0.1 }, { temperature: 2.1 }, { temperature: '1' }, { top_p: 1.1 }, { top_p: null },
  ]) assert.throws(() => normalize({ ...valid, ...patch }))
  assert.deepEqual(normalize({ ...valid, n: 1, temperature: 2, top_p: 0 }), { ...valid, n: 1, temperature: 2, top_p: 0 })
})
test('decodes only valid UTF-8 JSON objects and rejects encoded representations', () => {
  for (const bytes of [Buffer.from([0xc3, 0x28]), Buffer.from([0xff]), Buffer.from('null'), Buffer.from('[]'), Buffer.from('NaN'),
    Buffer.from('{'), Buffer.from('\ufeff' + JSON.stringify(valid)), Buffer.from('{"__proto__":{},' + JSON.stringify(valid).slice(1))]) {
    assert.throws(() => policy(bytes))
  }
  for (const encoding of ['gzip', 'br', 'deflate', 'identity, gzip']) assert.throws(() => policy(Buffer.from(JSON.stringify(valid)), { 'content-encoding': encoding }))
  assert.equal(JSON.parse(policy(Buffer.from(JSON.stringify(valid)), { 'content-encoding': 'identity', 'content-type': 'application/json; charset="utf-8"' })).model, 'fixture-a')
  assert.throws(() => policy(Buffer.from(JSON.stringify(valid)), { 'content-type': 'application/json; charset=utf-16' }))
})
test('reconstructs a single unambiguous JSON object and forces SSE usage', () => {
  const bytes = Buffer.from('{"model":"third","model":"fixture-a","messages":[{"role":"user","content":"https://example.test"}],"max_tokens":768,"stream":true,"stream_options":{"include_usage":false}}')
  const normalized = JSON.parse(policy(bytes))
  assert.deepEqual(normalized.stream_options, { include_usage: true })
  assert.equal(normalized.model, 'fixture-a')
  assert.equal(normalized.messages[0].content, 'https://example.test')
  assert.equal(policy(bytes).includes('third'), false)
})
