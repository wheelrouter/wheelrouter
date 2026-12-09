import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  finalize: vi.fn(),
  insertValues: vi.fn(),
  markDispatched: vi.fn(),
  reconcile: vi.fn(),
  reserve: vi.fn(),
  resolveKey: vi.fn(),
  updateSet: vi.fn(),
}))

vi.mock('drizzle-orm', () => ({ eq: vi.fn(() => ({ operator: 'eq' })) }))
vi.mock('#/db/schema', () => ({ usageEvent: { id: 'usage_event.id' } }))
vi.mock('#/db', () => ({
  db: {
    insert: vi.fn(() => ({ values: mocks.insertValues })),
    update: vi.fn(() => ({ set: mocks.updateSet })),
  },
}))
vi.mock('#/lib/background-tasks.server', () => ({ bindBackgroundTasks: (callback: unknown) => callback }))
vi.mock('#/lib/api-key-token-limit.server', () => ({
  ApiKeyNoLongerAuthorizedError: class extends Error {},
  ApiKeyTokenLimitExceededError: class extends Error {},
  ApiKeyTokenReservationConflictError: class extends Error {},
  applyApiKeyTokenLimitHeaders: vi.fn(),
  finalizeApiKeyTokenReservation: mocks.finalize,
  markApiKeyTokenReservationDispatched: mocks.markDispatched,
  reserveApiKeyTokens: mocks.reserve,
}))
vi.mock('#/lib/inference-admission.server', () => ({
  InferenceAdmissionLimitError: class extends Error {},
  createInferenceAdmissionErrorResponse: vi.fn(),
}))
vi.mock('#/lib/openai-compatible', () => ({
  openAIError: (message: string, status = 400, code = 'error') => Response.json({ error: { code, message } }, { status }),
}))
vi.mock('#/lib/sub2api-managed-account.server', () => ({ resolveManagedCoreKey: mocks.resolveKey }))
vi.mock('#/lib/sub2api-managed-client.server', () => ({
  readManagedCoreConfig: () => ({ instanceId: 'sandbox-image', environment: 'test', origin: 'http://127.0.0.1:8091',
    adminKey: 'unused', secret: 'x'.repeat(32), groupId: 1 }),
}))
vi.mock('#/lib/sub2api-managed-image-config', () => ({
  readManagedImageModels: () => [{ id: 'openai/gpt-image-2', name: 'GPT Image 2', upstreamModel: 'gpt-image-2',
    maxCostMicroUsd: 250_000, maxImages: 1, allowedSizes: ['1024x1024'], allowedQualities: ['auto'] }],
}))
vi.mock('#/lib/sub2api-managed-reconciliation.server', () => ({ reconcileManagedUsage: mocks.reconcile }))
vi.mock('#/lib/data-policy.server', () => ({
  getDataPolicyForUserId: vi.fn(async () => ({ zdrOpenAI: false, zdrNonFrontier: false,
    ignoredProviders: [], allowedProviders: [] })),
}))

const { handleManagedCoreImageGeneration } = await import('./sub2api-managed-image.server')

describe('managed Sub2API image dispatch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.insertValues.mockResolvedValue(undefined)
    mocks.updateSet.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) })
    mocks.reserve.mockResolvedValue({ created: true })
    mocks.resolveKey.mockResolvedValue({ apiKey: 'native-user-key', coreUserId: 27, coreKeyId: 81 })
    mocks.reconcile.mockResolvedValue('finalized')
  })

  it('uses the account-scoped native key and reconciles the exact image request', async () => {
    const transport = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ data: [{ url: 'https://cdn.invalid/image.png' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json', 'x-client-request-id': 'native-image-123' },
    }))
    vi.stubGlobal('fetch', transport)

    const response = await handleManagedCoreImageGeneration({
      actor: actor(),
      body: { model: 'openai/gpt-image-2', prompt: 'An abstract routing wheel', n: 1, size: '1024x1024' },
      request: new Request('https://gateway.example/images', {
        method: 'POST', headers: { 'idempotency-key': 'image-test-1' },
      }),
    })

    expect(response?.status).toBe(200)
    expect(await response?.json()).toEqual({ data: [{ url: 'https://cdn.invalid/image.png' }] })
    expect(transport).toHaveBeenCalledOnce()
    const [url, init] = transport.mock.calls[0]!
    expect(url).toBe('http://127.0.0.1:8091/v1/images/generations')
    expect(init.headers).toMatchObject({ authorization: 'Bearer native-user-key', 'idempotency-key': 'image-test-1' })
    expect(JSON.parse(String(init.body))).toEqual({ model: 'gpt-image-2', prompt: 'An abstract routing wheel', n: 1,
      size: '1024x1024' })
    expect(mocks.reserve).toHaveBeenCalledWith(expect.objectContaining({
      apiKeyId: 'key_image', estimatedCostMicroUsd: 250_000, modelId: 'openai/gpt-image-2',
    }))
    expect(mocks.insertValues).toHaveBeenCalledWith(expect.objectContaining({
      apiType: 'images', nativeUserId: 27, nativeKeyId: 81, provider: 'openai',
    }))
    expect(mocks.markDispatched).toHaveBeenCalledOnce()
    expect(mocks.reconcile).toHaveBeenCalledOnce()
  })

  it('does not redispatch an idempotent request that was already admitted', async () => {
    mocks.reserve.mockResolvedValue({ created: false })
    const transport = vi.fn((_url: string, _init: RequestInit) => Promise.reject(new Error('must not dispatch')))
    vi.stubGlobal('fetch', transport)
    const response = await handleManagedCoreImageGeneration({ actor: actor(),
      body: { model: 'openai/gpt-image-2', prompt: 'A wheel', size: '1024x1024' },
      request: new Request('https://gateway.example/images', { method: 'POST', headers: { 'idempotency-key': 'same' } }) })
    expect(response?.status).toBe(409)
    expect(transport).not.toHaveBeenCalled()
    expect(mocks.resolveKey).not.toHaveBeenCalled()
  })

  it.each([
    [{ model: 'openai/gpt-image-2', prompt: 'A wheel', size: '2048x2048' }, 'managed_core_image_size_not_allowed'],
    [{ model: 'openai/gpt-image-2', prompt: 'A wheel', size: '1024x1024', n: 2 }, 'managed_core_image_count_not_allowed'],
    [{ model: 'openai/gpt-image-2', prompt: 'A wheel', size: '1024x1024', quality: 'high' }, 'managed_core_image_quality_not_allowed'],
  ])('rejects image options outside the priced request envelope', async (body, code) => {
    const response = await handleManagedCoreImageGeneration({ actor: actor(), body,
      request: new Request('https://gateway.example/images', { method: 'POST' }) })
    expect(response?.status).toBe(400)
    expect((await response?.json()).error.code).toBe(code)
    expect(mocks.reserve).not.toHaveBeenCalled()
  })
})

function actor() {
  return { allowedModels: [], apiKeyId: 'key_image', apiKeyHash: 'hash_image', apiKeyName: 'Image key',
    creatorUserId: 'user_123', budgetResetInterval: 'monthly', canManageKeys: false, expiresAt: null,
    includeByokUsageInLimits: true, lastUsedAt: null, monthlyBudgetMicroUsd: null,
    requestsPerMinute: 1000, userId: 'user_123', workspaceId: null }
}
