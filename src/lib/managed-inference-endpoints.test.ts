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

function request(path: string) {
  return new Request(`http://localhost${path}`, {
    method: 'POST', headers: { authorization: 'Bearer fixture', 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'openai/gpt-4.1-mini', prompt: 'hello' }),
  })
}

beforeEach(() => {
  vi.stubEnv('SUB2API_MANAGED_ENABLED', 'true')
  vi.stubEnv('PLATFORM_ALLOWED_MODELS', undefined)
  vi.stubEnv('INVITE_ONLY_ENABLED', undefined)
  findUserIdByApiKey.mockReset()
  findUserIdByApiKey.mockResolvedValue(actor)
})
afterEach(() => vi.unstubAllEnvs())

describe('managed inference endpoint authorization', () => {
  it.each(['/completions', '/v1/completions', '/api/v1/completions'])(
    'rejects the legacy direct/BYOK completion path %s', async path => {
      const result = await authenticateInferenceApiRequest(request(path))
      expect(result).toBeInstanceOf(Response)
      if (!(result instanceof Response)) throw new Error('Expected managed endpoint denial')
      expect(result.status).toBe(400)
      expect(await result.json()).toMatchObject({ error: { code: 'managed_core_unsupported_endpoint' } })
    },
  )

  it.each(['/unregistered/chat/completions', '/foo/responses', '/api/v1/images', '/v1/images'])(
    'rejects an unregistered path with an otherwise supported suffix %s', async path => {
      const result = await authenticateInferenceApiRequest(request(path))
      expect(result).toBeInstanceOf(Response)
      if (!(result instanceof Response)) throw new Error('Expected managed endpoint denial')
      expect((await result.json()).error.code).toBe('managed_core_unsupported_endpoint')
    },
  )

  it.each([
    '/chat/completions', '/v1/chat/completions', '/api/v1/chat/completions', '/api/chat/completions',
    '/responses', '/v1/responses', '/api/v1/responses', '/images',
  ])('retains the actual managed handler path %s and leaves its body readable', async path => {
    const req = request(`${path}?fixture=1`)
    expect(await authenticateInferenceApiRequest(req)).toEqual(actor)
    expect(await req.json()).toEqual({ model: 'openai/gpt-4.1-mini', prompt: 'hello' })
  })

  it.each(['false', undefined])('preserves existing legacy admission when managed mode is %s', async setting => {
    vi.stubEnv('SUB2API_MANAGED_ENABLED', setting)
    expect(await authenticateInferenceApiRequest(request('/v1/completions'))).toEqual(actor)
  })
})
