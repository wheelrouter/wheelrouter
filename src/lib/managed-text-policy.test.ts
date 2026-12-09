import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('#/lib/api-keys.server', () => ({ findUserIdByApiKey: vi.fn() }))
const { findUserIdByApiKey } = vi.mocked(await import('#/lib/api-keys.server'))
const { authenticateInferenceApiRequest } = await import('#/lib/openai-compatible')
const actor = {
  allowedModels: [], apiKeyHash: 'fixture', apiKeyId: 'fixture-key',
  apiKeyName: 'Fixture key', creatorUserId: 'user', budgetResetInterval: 'monthly',
  canManageKeys: false, expiresAt: null, includeByokUsageInLimits: false,
  lastUsedAt: null, monthlyBudgetMicroUsd: null, requestsPerMinute: null,
  userId: 'user', workspaceId: null,
}

function request(body: unknown, path = '/v1/chat/completions') {
  return new Request(`http://localhost${path}`, { method: 'POST', headers: { authorization: 'Bearer fixture', 'content-type': 'application/json' }, body: JSON.stringify(body) })
}
const valid = { model: 'openai/gpt-4.1-mini', messages: [{ role: 'user', content: 'hello' }] }
beforeEach(() => {
  vi.stubEnv('SUB2API_MANAGED_ENABLED', 'true')
  vi.stubEnv('SUB2API_MANAGED_TEXT_ONLY', 'true')
  vi.stubEnv('PLATFORM_ALLOWED_MODELS', undefined)
  vi.stubEnv('INVITE_ONLY_ENABLED', undefined)
  findUserIdByApiKey.mockReset()
  findUserIdByApiKey.mockResolvedValue(actor)
})
afterEach(() => vi.unstubAllEnvs())

describe('managed text authenticated ingress', () => {
  it.each([
    { tools: [] }, { provider: {} }, { previous_response_id: 'old' },
    { messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }] },
    { messages: [{ role: 'tool', content: 'hello' }] },
    { messages: Array.from({ length: 33 }, () => ({ role: 'user', content: 'x' })) },
    { messages: [{ role: 'user', content: '你'.repeat(5462) }] },
    { max_tokens: 769 }, { n: 2 }, { max_tokens: 1, max_completion_tokens: 1 },
    { stream_options: { include_usage: true, extra: true } },
  ])('rejects unsafe body %j before inference', async patch => {
    const response = await authenticateInferenceApiRequest(request({ ...valid, ...patch }))
    expect(response).toBeInstanceOf(Response)
    if (!(response instanceof Response)) throw new Error('Expected rejection')
    expect(response.status).toBe(400)
    expect((await response.json()).error.code).toBe('managed_text_invalid_request')
  })
  it.each(['/responses', '/v1/responses', '/api/v1/responses', '/images', '/v1/completions', '/fake/chat/completions'])(
    'rejects non-text endpoint %s', async path => {
      const response = await authenticateInferenceApiRequest(request(valid, path))
      expect(response).toBeInstanceOf(Response)
      if (!(response instanceof Response)) throw new Error('Expected rejection')
      expect((await response.json()).error.code).toBe('managed_text_unsupported_endpoint')
    })
  it.each(['TRUE', '', 'yes'])('fails closed on invalid flag %j', async flag => {
    vi.stubEnv('SUB2API_MANAGED_TEXT_ONLY', flag)
    const response = await authenticateInferenceApiRequest(request(valid))
    expect(response).toBeInstanceOf(Response)
    if (!(response instanceof Response)) throw new Error('Expected rejection')
    expect(response.status).toBe(503)
  })
  it('requires managed mode', async () => {
    vi.stubEnv('SUB2API_MANAGED_ENABLED', 'false')
    const response = await authenticateInferenceApiRequest(request(valid))
    expect(response).toBeInstanceOf(Response)
    if (!(response instanceof Response)) throw new Error('Expected rejection')
    expect(response.status).toBe(503)
  })
  it.each(['false', undefined])('preserves existing body with flag %j', async flag => {
    vi.stubEnv('SUB2API_MANAGED_TEXT_ONLY', flag)
    expect(await authenticateInferenceApiRequest(request({ ...valid, tools: [] }))).toEqual(actor)
  })
  it.each(['/chat/completions', '/v1/chat/completions', '/api/v1/chat/completions', '/api/chat/completions'])(
    'allows actual CC alias %s without consuming body', async path => {
      const req = request(valid, path)
      expect(await authenticateInferenceApiRequest(req)).toEqual(actor)
      expect(await req.json()).toEqual(valid)
    })
})

const { normalizeManagedTextBody } = await import('#/lib/sub2api-managed-text-policy.server')
describe('managed text normalized dispatch body', () => {
  it.each(['auto', 'gateway/auto', 'openrouter/auto', 'openai/gpt-4.1-mini:nitro', 'openai/gpt-4.1-mini:floor'])(
    'rejects model routing alias %s', model => {
      expect(normalizeManagedTextBody({ ...valid, model }, '/v1/chat/completions')).toBeInstanceOf(Response)
    })
  it('injects 768 output default and reconstructs usage-enabled SSE', () => {
    const body = { ...valid, stream: true, stream_options: { include_usage: false }, temperature: 0, top_p: 1 }
    expect(normalizeManagedTextBody(body, '/v1/chat/completions')).toEqual({
      ...body, max_tokens: 768, stream_options: { include_usage: true },
    })
    expect(body.stream_options.include_usage).toBe(false)
    expect(normalizeManagedTextBody(valid, '/v1/chat/completions')).toEqual({ ...valid, max_tokens: 768 })
  })
  it('retains one explicit max_completion_tokens bound', () => {
    expect(normalizeManagedTextBody({ ...valid, max_completion_tokens: 1, n: 1 }, '/v1/chat/completions'))
      .toEqual({ ...valid, max_completion_tokens: 1, n: 1 })
  })
  it('accepts exactly 16 KiB parsed UTF-8 text including ordinary URLs', () => {
    const body = { ...valid, messages: [{ role: 'user', content: '你'.repeat(5461) + 'a' }] }
    expect(normalizeManagedTextBody(body, '/v1/chat/completions')).not.toBeInstanceOf(Response)
    expect(normalizeManagedTextBody({ ...valid, messages: [{ role: 'user', content: 'https://example.com' }] }, '/v1/chat/completions')).not.toBeInstanceOf(Response)
  })
  it.each([
    { max_tokens: null }, { max_tokens: 0 }, { max_tokens: 1.5 }, { temperature: NaN }, { top_p: 1.1 },
    { stream: 1 }, { stream_options: null }, { stream_options: { include_usage: 1 } },
    { messages: [{ role: 'user', content: 'ok', name: 'hidden' }] },
    { messages: [{ role: ['user'], content: 'ok' }] },
    { messages: [] }, { model: 'm'.repeat(257) }, { model: '' }, { model: ' auto ' }, { reasoning: {} }, { cache: false },
    { attachments: [] }, { models: ['openai/gpt-4.1-mini'] },
  ])('rejects malformed/unsupported fields %j', patch => {
    expect(normalizeManagedTextBody({ ...valid, ...patch }, '/v1/chat/completions')).toBeInstanceOf(Response)
  })
  it('rejects JSON own __proto__ rather than silently stripping it', () => {
    const body = JSON.parse(JSON.stringify(valid).replace('"model":', '"__proto__":{},"model":'))
    expect(normalizeManagedTextBody(body, '/v1/chat/completions')).toBeInstanceOf(Response)
  })
  it.each(['false', undefined])('preserves exact body identity when %j', value => {
    vi.stubEnv('SUB2API_MANAGED_TEXT_ONLY', value)
    const body = { tools: [], unknown: true }
    expect(normalizeManagedTextBody(body, '/unrestricted')).toBe(body)
  })
})
