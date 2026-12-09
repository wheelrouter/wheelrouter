import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createProviderChannelDashboardApi } from './provider-channel-dashboard-api.server'

const readCurrentSession = vi.fn()
const listApiKeysForUser = vi.fn()
const listProviderChannelsForOperator = vi.fn()
const updateProviderChannelForOperator = vi.fn()

const api = createProviderChannelDashboardApi({
  listApiKeysForUser,
  listProviderChannelsForOperator,
  readCurrentSession,
  updateProviderChannelForOperator,
})

const channel = (patch: Record<string, unknown> = {}) => ({
  baseUrl: 'https://api.openai.com/v1',
  createdAt: new Date('2026-09-24T00:00:00.000Z'),
  dataPolicy: 'configurable' as const,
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
  status: 'enabled' as const,
  supportedModels: ['openai/gpt-5'],
  updatedAt: new Date('2026-09-24T00:00:00.000Z'),
  weight: 100,
  ...patch,
})

function request(method = 'GET', body?: unknown, origin = 'https://gateway.example') {
  return new Request('https://gateway.example/api/provider-channels', {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(origin ? { origin } : {}),
    },
    method,
  })
}

function expectPrivate(response: Response) {
  expect(response.headers.get('cache-control')).toBe('private, no-store')
  expect(response.headers.get('vary')).toBe('Cookie')
}

beforeEach(() => {
  vi.clearAllMocks()
  readCurrentSession.mockResolvedValue({ user: { id: 'user-1' } })
  listApiKeysForUser.mockResolvedValue([{
    canManageKeys: true,
    disabledAt: null,
    expiresAt: null,
  }])
})

describe('provider channel dashboard session BFF', () => {
  it('requires a signed-in session without consulting API keys or storage', async () => {
    readCurrentSession.mockResolvedValue(null)

    const response = await api.list(request())

    expect(response.status).toBe(401)
    expectPrivate(response)
    expect(await response.json()).toEqual({ code: 'unauthorized', error: 'Unauthorized' })
    expect(listApiKeysForUser).not.toHaveBeenCalled()
    expect(listProviderChannelsForOperator).not.toHaveBeenCalled()
  })

  it.each([
    { canManageKeys: false, disabledAt: null, expiresAt: null },
    { canManageKeys: true, disabledAt: '2026-09-23T00:00:00.000Z', expiresAt: null },
    { canManageKeys: true, disabledAt: null, expiresAt: '2000-01-01T00:00:00.000Z' },
    { canManageKeys: true, disabledAt: null, expiresAt: 'not-a-date' },
  ])('rejects users without an active management key', async (key) => {
    listApiKeysForUser.mockResolvedValue([key])

    const response = await api.list(request())

    expect(response.status).toBe(403)
    expectPrivate(response)
    expect(await response.json()).toEqual({
      code: 'management_permission_required',
      error: 'An active management key is required.',
    })
    expect(listApiKeysForUser).toHaveBeenCalledWith('user-1')
    expect(listProviderChannelsForOperator).not.toHaveBeenCalled()
  })

  it('lists the existing safe projection without returning key material', async () => {
    listProviderChannelsForOperator.mockResolvedValue([
      channel({ keyReference: 'secret/providers/openai', plaintextKey: 'never-return-me' }),
    ])

    const response = await api.list(request())
    const body = await response.json()

    expect(response.status).toBe(200)
    expectPrivate(response)
    expect(body).toMatchObject({
      data: [{ id: 'channel_openai_primary', key_configured: true }],
      object: 'list',
    })
    expect(JSON.stringify(body)).not.toContain('secret/providers/openai')
    expect(JSON.stringify(body)).not.toContain('never-return-me')
  })

  it('rejects cross-origin PATCH before session, key, or channel storage access', async () => {
    const response = await api.update(
      request('PATCH', { status: 'disabled' }, 'https://attacker.example'),
      'channel_openai_primary',
    )

    expect(response.status).toBe(403)
    expectPrivate(response)
    expect(await response.json()).toEqual({
      code: 'invalid_origin',
      error: 'Mutation requests must come from the same origin.',
    })
    expect(readCurrentSession).not.toHaveBeenCalled()
    expect(listApiKeysForUser).not.toHaveBeenCalled()
    expect(updateProviderChannelForOperator).not.toHaveBeenCalled()
  })

  it('updates through the shared mutation validator and safe projection', async () => {
    updateProviderChannelForOperator.mockResolvedValue(
      channel({ keyReference: 'secret/providers/openai', status: 'disabled' }),
    )

    const response = await api.update(
      request('PATCH', { status: 'disabled', weight: 20 }),
      'channel_openai_primary',
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expectPrivate(response)
    expect(updateProviderChannelForOperator).toHaveBeenCalledWith(
      'channel_openai_primary',
      { status: 'disabled', weight: 20 },
    )
    expect(body).toMatchObject({ id: 'channel_openai_primary', status: 'disabled' })
    expect(JSON.stringify(body)).not.toContain('secret/providers/openai')
  })

  it('fails closed on unsupported fields without calling channel storage', async () => {
    const response = await api.update(
      request('PATCH', { api_key: 'plaintext-must-not-be-accepted' }),
      'channel_openai_primary',
    )

    expect(response.status).toBe(400)
    expectPrivate(response)
    expect(await response.json()).toMatchObject({
      code: 'unknown_provider_channel_field',
    })
    expect(updateProviderChannelForOperator).not.toHaveBeenCalled()
  })

  it('returns stable, private, secret-free storage and validation errors', async () => {
    updateProviderChannelForOperator.mockResolvedValueOnce({ error: 'invalid_status' })
    const invalid = await api.update(
      request('PATCH', { status: 'unknown' }),
      'channel_openai_primary',
    )
    expect(invalid.status).toBe(400)
    expectPrivate(invalid)
    expect(await invalid.json()).toEqual({
      code: 'invalid_status',
      error: 'Provider channel is invalid: invalid_status.',
    })

    listProviderChannelsForOperator.mockRejectedValueOnce(
      new Error('postgres://user:password@example/db'),
    )
    const unavailable = await api.list(request())
    expect(unavailable.status).toBe(503)
    expectPrivate(unavailable)
    expect(await unavailable.json()).toEqual({
      code: 'provider_channel_store_failed',
      error: 'Provider channels are temporarily unavailable.',
    })
  })
})
