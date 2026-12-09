import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('#/lib/api-keys.server', () => ({ findUserIdByApiKey: vi.fn() }))

const { findUserIdByApiKey } = vi.mocked(await import('#/lib/api-keys.server'))
const { handleImageGenerationApiPost, handleImageModelEndpointsRequest, handleImageModelsListRequest } = await import('./image-api.server')

describe('Image API compatibility', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    delete process.env.SUB2API_MANAGED_ENABLED
    delete process.env.SUB2API_MANAGED_IMAGE_MODELS_JSON
  })
  afterEach(() => {
    for (const key of ['SUB2API_MANAGED_ENABLED', 'SUB2API_MANAGED_ENVIRONMENT', 'SUB2API_MANAGED_INSTANCE_ID',
      'SUB2API_MANAGED_API_BASE_URL', 'SUB2API_MANAGED_ADMIN_KEY', 'SUB2API_MANAGED_SECRET',
      'SUB2API_MANAGED_GROUP_ID', 'SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD', 'SUB2API_MANAGED_SANDBOX',
      'SUB2API_MANAGED_IMAGE_MODELS_JSON']) delete process.env[key]
  })

  it('keeps the adapter disabled unless an explicitly priced managed image model is configured', async () => {
    findUserIdByApiKey.mockResolvedValue(actor())
    const response = await handleImageGenerationApiPost(request({ model: 'openai/gpt-image-2', prompt: 'A wheel' }))
    expect(response.status).toBe(501)
    expect((await response.json()).error.code).toBe('unsupported_openrouter_endpoint')
  })

  it('validates requests before considering managed dispatch', async () => {
    findUserIdByApiKey.mockResolvedValue(actor())
    const response = await handleImageGenerationApiPost(request({ model: 'openai/gpt-image-2' }))
    expect(response.status).toBe(400)
    expect((await response.json()).error).toMatchObject({ code: 'missing_prompt', param: 'prompt' })
  })

  it('fails closed when managed mode has not explicitly priced the requested image model', async () => {
    findUserIdByApiKey.mockResolvedValue(actor())
    Object.assign(process.env, {
      SUB2API_MANAGED_ENABLED: 'true', SUB2API_MANAGED_ENVIRONMENT: 'test',
      SUB2API_MANAGED_INSTANCE_ID: 'sandbox-image', SUB2API_MANAGED_API_BASE_URL: 'http://127.0.0.1:8091/api/v1',
      SUB2API_MANAGED_ADMIN_KEY: 'admin-test-key', SUB2API_MANAGED_SECRET: 'x'.repeat(32),
      SUB2API_MANAGED_GROUP_ID: '1', SUB2API_MANAGED_SANDBOX: 'isolated',
      SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD: '1000000',
      SUB2API_MANAGED_IMAGE_MODELS_JSON: '[]',
    })
    const disabled = await handleImageGenerationApiPost(request({ model: 'openai/gpt-image-2', prompt: 'A wheel' }))
    expect(disabled.status).toBe(501)

    process.env.SUB2API_MANAGED_IMAGE_MODELS_JSON = JSON.stringify([{
      id: 'openai/gpt-image-3', name: 'GPT Image 3', upstream_model: 'gpt-image-3', max_cost_micro_usd: 250_000,
      max_images: 1, allowed_sizes: ['1024x1024'], allowed_qualities: ['auto'],
    }])
    const absent = await handleImageGenerationApiPost(request({ model: 'openai/gpt-image-2', prompt: 'A wheel' }))
    expect(absent.status).toBe(404)
    expect((await absent.json()).error.code).toBe('model_not_found')
  })

  it('publishes only explicitly configured managed image models and endpoints', async () => {
    findUserIdByApiKey.mockResolvedValue(actor())
    configureManagedImages()
    const list = await handleImageModelsListRequest().json()
    expect(list.data).toEqual([expect.objectContaining({ id: 'openai/gpt-image-2', name: 'GPT Image 2',
      supports_streaming: true })])
    const detail = await handleImageModelEndpointsRequest(request({}, 'GET'), 'openai', 'gpt-image-2')
    expect(detail.status).toBe(200)
    expect(await detail.json()).toEqual({ id: 'openai/gpt-image-2', endpoints: [{ name: 'Sub2API managed',
      model_name: 'gpt-image-2', max_cost_micro_usd: 250_000, max_images: 1,
      allowed_sizes: ['1024x1024'], allowed_qualities: ['auto'] }] })
  })

  it('does not advertise image models when the managed core configuration is incomplete', async () => {
    process.env.SUB2API_MANAGED_ENABLED = 'true'
    process.env.SUB2API_MANAGED_IMAGE_MODELS_JSON = JSON.stringify([{
      id: 'openai/gpt-image-2', name: 'GPT Image 2', upstream_model: 'gpt-image-2', max_cost_micro_usd: 250_000,
      max_images: 1, allowed_sizes: ['1024x1024'], allowed_qualities: ['auto'],
    }])
    expect(await handleImageModelsListRequest().json()).toEqual({ data: [] })
  })

  it('does not advertise malformed image pricing configuration', async () => {
    configureManagedImages()
    process.env.SUB2API_MANAGED_IMAGE_MODELS_JSON = '[{"id":"openai/gpt-image-2"}]'
    expect(await handleImageModelsListRequest().json()).toEqual({ data: [] })
  })
})

function configureManagedImages() {
  Object.assign(process.env, {
    SUB2API_MANAGED_ENABLED: 'true', SUB2API_MANAGED_ENVIRONMENT: 'test',
    SUB2API_MANAGED_INSTANCE_ID: 'sandbox-image', SUB2API_MANAGED_API_BASE_URL: 'http://127.0.0.1:8091/api/v1',
    SUB2API_MANAGED_ADMIN_KEY: 'admin-test-key', SUB2API_MANAGED_SECRET: 'x'.repeat(32),
    SUB2API_MANAGED_GROUP_ID: '1', SUB2API_MANAGED_SANDBOX: 'isolated',
    SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD: '1000000',
    SUB2API_MANAGED_IMAGE_MODELS_JSON: JSON.stringify([{
      id: 'openai/gpt-image-2', name: 'GPT Image 2', upstream_model: 'gpt-image-2', max_cost_micro_usd: 250_000,
      max_images: 1, allowed_sizes: ['1024x1024'], allowed_qualities: ['auto'],
    }]),
  })
}

function request(body: Record<string, unknown>, method = 'POST') {
  return new Request('https://gateway.example/images', { method,
    headers: { authorization: 'Bearer sk-agw_test', 'content-type': 'application/json' },
    ...(method === 'GET' ? {} : { body: JSON.stringify(body) }) })
}

function actor() {
  return { allowedModels: [], apiKeyId: 'key_image', apiKeyHash: 'hash_image', apiKeyName: 'Image key',
    creatorUserId: 'user_123', budgetResetInterval: 'monthly', canManageKeys: false, expiresAt: null,
    includeByokUsageInLimits: true, lastUsedAt: null, monthlyBudgetMicroUsd: null,
    requestsPerMinute: 1000, userId: 'user_123', workspaceId: null }
}
