import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('#/lib/api-keys.server', () => ({ findUserIdByApiKey: vi.fn() }))
const { findUserIdByApiKey } = vi.mocked(await import('#/lib/api-keys.server'))
const { authenticateInferenceApiRequest } = await import('#/lib/openai-compatible')

beforeEach(() => {
  vi.stubEnv('PLATFORM_ALLOWED_MODELS', 'openai/gpt-4.1-mini,openai/gpt-4.1')
  vi.stubEnv('SUB2API_MANAGED_ENABLED', 'false')
  findUserIdByApiKey.mockResolvedValue({
    allowedModels: [], apiKeyHash: 'fixture', apiKeyId: 'fixture-key',
    apiKeyName: 'User-created unrestricted key', creatorUserId: 'user',
    budgetResetInterval: 'monthly', canManageKeys: false, expiresAt: null,
    includeByokUsageInLimits: true, lastUsedAt: null, monthlyBudgetMicroUsd: null,
    requestsPerMinute: null, userId: 'user', workspaceId: null,
  })
})
afterEach(() => vi.unstubAllEnvs())

function request(body: unknown, path = '/v1/chat/completions') {
  return new Request(`http://localhost${path}`, {
    method: 'POST', headers: { authorization: 'Bearer fixture', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('platform model restriction at the authenticated inference boundary', () => {
  it.each(['/v1/chat/completions', '/v1/responses', '/v1/embeddings', '/v1/images/generations', '/v1/audio/speech', '/api/chat/completions'])(
    'rejects a user-created unrestricted key on %s', async path => {
      const result = await authenticateInferenceApiRequest(request({ model: 'openai/gpt-5.6-terra' }, path))
      expect(result).toBeInstanceOf(Response)
      if (!(result instanceof Response)) throw Error('Expected model denial')
      expect(result.status).toBe(403)
      expect(await result.json()).toMatchObject({ error: { code: 'model_not_allowed' } })
    },
  )
  it('rejects a forbidden fallback as well as the primary model', async () => {
    const result = await authenticateInferenceApiRequest(request({ model: 'openai/gpt-4.1-mini', models: ['openai/gpt-5.6-terra'] }))
    expect(result).toBeInstanceOf(Response)
  })
  it('allows a selected model and leaves the body readable for the endpoint', async () => {
    const req = request({ model: 'gpt-4.1-mini' })
    expect(await authenticateInferenceApiRequest(req)).not.toBeInstanceOf(Response)
    expect(await req.json()).toEqual({ model: 'gpt-4.1-mini' })
  })
  it.each(['', '   ', '*', 'openai/gpt-4.1-mini, *'])('fails closed for invalid configured policy %j', async raw => {
    vi.stubEnv('PLATFORM_ALLOWED_MODELS', raw)
    const result = await authenticateInferenceApiRequest(request({ model: 'openai/gpt-4.1-mini' }))
    expect(result).toBeInstanceOf(Response)
    if (!(result instanceof Response)) throw Error('Expected configuration denial')
    expect(result.status).toBe(503)
  })
})


it('does not let a routing alias or shortcut authorize an unlisted model', async () => {
  for (const model of ['openai/nitro', 'openai/gpt-5.6-terra:nitro', 'openrouter/auto']) {
    const result = await authenticateInferenceApiRequest(request({ model }))
    expect(result).toBeInstanceOf(Response)
    if (!(result instanceof Response)) throw Error('Expected model denial')
    expect(result.status).toBe(403)
  }
})

it('keeps historical unrestricted behavior only when the platform setting is absent', async () => {
  vi.stubEnv('PLATFORM_ALLOWED_MODELS', undefined)
  expect(await authenticateInferenceApiRequest(request({ model: 'openai/gpt-5.6-terra' }))).not.toBeInstanceOf(Response)
})
