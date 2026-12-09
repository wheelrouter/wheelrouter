import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const authenticateApiRequest = vi.fn()
const openAIError = vi.fn((message: string, status: number, code: string, type: string) =>
  Response.json({ error: { code, message, type } }, { status }),
)
const createProviderChannelForOperator = vi.fn()
const listProviderChannelsForOperator = vi.fn()
const updateProviderChannelForOperator = vi.fn()

vi.mock('#/lib/openai-compatible', () => ({ authenticateApiRequest, openAIError }))
vi.mock('#/lib/provider-channels.server', () => ({
  createProviderChannelForOperator,
  listProviderChannelsForOperator,
  updateProviderChannelForOperator,
}))

const {
  handleProviderChannelCreateRequest,
  handleProviderChannelListRequest,
  handleProviderChannelUpdateRequest,
} = await import('./provider-channels-api.server')

const channel = (patch: Record<string, unknown> = {}) => ({
  baseUrl: 'https://api.openai.com/v1',
  createdAt: new Date('2026-09-24T00:00:00.000Z'),
  dataPolicy: 'configurable',
  failureCount: 0,
  features: { streaming: true, structuredOutputs: true, tools: true },
  id: 'channel_openai_primary',
  keyConfigured: true,
  lastErrorCode: null,
  lastHealthyAt: null,
  name: 'OpenAI primary',
  nextRecoveryProbeAt: null,
  priority: 10,
  provider: 'openai',
  regions: ['us'],
  routingGroup: 'default',
  status: 'enabled',
  supportedModels: ['openai/gpt-5'],
  updatedAt: new Date('2026-09-24T00:00:00.000Z'),
  weight: 100,
  ...patch,
})

function request(method = 'GET', body?: unknown) {
  return new Request('https://gateway.example/api/v1/provider-channels', {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    method,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  authenticateApiRequest.mockResolvedValue({ canManageKeys: true })
})

afterEach(() => vi.useRealTimers())

describe('provider channel operator API', () => {
  it('requires a management key before accessing channels', async () => {
    authenticateApiRequest.mockResolvedValue({ canManageKeys: false })
    const response = await handleProviderChannelListRequest(request())
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({
      error: { code: 'management_permission_required', type: 'permission_error' },
    })
    expect(listProviderChannelsForOperator).not.toHaveBeenCalled()
  })

  it('returns an OpenAI-style safe list and strips unexpected credential fields', async () => {
    listProviderChannelsForOperator.mockResolvedValue([
      channel({ keyReference: 'must-never-cross-the-api' }),
    ])
    const response = await handleProviderChannelListRequest(request())
    const body = await response.json()
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('vary')).toBe('Authorization')
    expect(body).toMatchObject({
      object: 'list',
      data: [{
        features: {
          streaming: true,
          structured_outputs: true,
          tools: true,
        },
        id: 'channel_openai_primary',
        key_configured: true,
        next_recovery_probe_at: null,
        recovery_probe_due: false,
        routing_group: 'default',
      }],
    })
    expect(JSON.stringify(body)).not.toContain('must-never-cross-the-api')
    expect(JSON.stringify(body)).not.toContain('keyReference')
  })

  it('projects recovery timing without exposing internal timestamps or credentials', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-24T00:00:30.000Z'))
    listProviderChannelsForOperator.mockResolvedValue([
      channel({
        failureCount: 3,
        keyReference: 'secret/provider/openai',
        nextRecoveryProbeAt: new Date('2026-09-24T00:00:30.000Z'),
        status: 'degraded',
        updatedAt: new Date('2026-09-24T00:00:00.000Z'),
      }),
    ])

    const response = await handleProviderChannelListRequest(request())
    const body = await response.json()
    expect(body.data[0]).toMatchObject({
      next_recovery_probe_at: '2026-09-24T00:00:30.000Z',
      recovery_probe_due: true,
    })
    expect(JSON.stringify(body)).not.toContain('secret/provider/openai')
  })

  it('creates a channel and returns 201 without its key reference', async () => {
    createProviderChannelForOperator.mockResolvedValue(channel({ keyReference: 'secret/ref' }))
    const response = await handleProviderChannelCreateRequest(request('POST', {
      base_url: 'https://api.openai.com/v1',
      data_policy: 'configurable',
      key_reference: 'secret/ref',
      name: 'OpenAI primary',
      provider: 'openai',
      routing_group: 'default',
      supported_models: ['openai/gpt-5'],
      supports_streaming: true,
      supports_structured_outputs: true,
      supports_tools: true,
    }))
    const body = await response.json()
    expect(response.status).toBe(201)
    expect(createProviderChannelForOperator).toHaveBeenCalledWith(expect.objectContaining({
      baseUrl: 'https://api.openai.com/v1',
      dataPolicy: 'configurable',
      keyReference: 'secret/ref',
      routingGroup: 'default',
      supportedModels: ['openai/gpt-5'],
      supportsStreaming: true,
      supportsStructuredOutputs: true,
      supportsTools: true,
    }))
    expect(body).toMatchObject({ id: 'channel_openai_primary', key_configured: true })
    expect(JSON.stringify(body)).not.toContain('secret/ref')
  })

  it('maps stable validation codes to a 400 OpenAI error envelope', async () => {
    createProviderChannelForOperator.mockResolvedValue({ error: 'invalid_provider' })
    const response = await handleProviderChannelCreateRequest(request('POST', { provider: 'invalid' }))
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: { code: 'invalid_provider', type: 'invalid_request_error' },
    })
  })

  it('fails closed on unknown or camelCase public fields', async () => {
    const response = await handleProviderChannelCreateRequest(request('POST', {
      keyReference: 'secret/ref',
      name: 'OpenAI primary',
      provider: 'openai',
    }))
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: { code: 'unknown_provider_channel_field' },
    })
    expect(createProviderChannelForOperator).not.toHaveBeenCalled()
  })

  it('updates or disables through PATCH and returns 404 for missing channels', async () => {
    updateProviderChannelForOperator.mockResolvedValueOnce(channel({ status: 'disabled' }))
    const disabled = await handleProviderChannelUpdateRequest(
      request('PATCH', { status: 'disabled' }),
      'channel_openai_primary',
    )
    expect(disabled.status).toBe(200)
    expect(await disabled.json()).toMatchObject({ status: 'disabled' })
    expect(updateProviderChannelForOperator).toHaveBeenCalledWith(
      'channel_openai_primary',
      { status: 'disabled' },
    )

    updateProviderChannelForOperator.mockResolvedValueOnce(null)
    const missing = await handleProviderChannelUpdateRequest(
      request('PATCH', { weight: 10 }),
      'channel_missing',
    )
    expect(missing.status).toBe(404)
    expect(await missing.json()).toMatchObject({ error: { code: 'provider_channel_not_found' } })
  })

  it('rejects malformed JSON before calling the store', async () => {
    const response = await handleProviderChannelCreateRequest(new Request(
      'https://gateway.example/api/v1/provider-channels',
      { body: '{', headers: { 'content-type': 'application/json' }, method: 'POST' },
    ))
    expect(response.status).toBe(400)
    expect(createProviderChannelForOperator).not.toHaveBeenCalled()
  })
})
