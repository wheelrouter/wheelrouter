import { beforeEach, describe, expect, it, vi } from 'vitest'

const boundary = vi.hoisted(() => ({
  authenticate: vi.fn(),
  getDestination: vi.fn(),
  listHistory: vi.fn(),
  openAIError: vi.fn(
    (message: string, status: number, code: string, type: string) =>
      Response.json({ error: { code, message, type } }, { status }),
  ),
}))

vi.mock('#/lib/openai-compatible', () => ({
  authenticateApiRequest: boundary.authenticate,
  openAIError: boundary.openAIError,
}))
vi.mock('#/lib/observability-destinations.server', () => ({
  getOpenRouterObservabilityDestinationForUser: boundary.getDestination,
}))
vi.mock('#/lib/observability-delivery-history.server', () => ({
  listObservabilityDeliveryHistoryForUser: boundary.listHistory,
}))

const { handleOpenRouterObservabilityDeliveryHistoryListRequest } =
  await import('./observability-destinations-api.server')

function request(search = '') {
  return new Request(
    `https://gateway.example/observability/destinations/dest_1/deliveries${search}`,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  boundary.authenticate.mockResolvedValue({
    canManageKeys: true,
    userId: 'user_1',
  })
  boundary.getDestination.mockResolvedValue({
    data: { id: 'dest_1', workspace_id: 'workspace_1' },
  })
  boundary.listHistory.mockResolvedValue({
    data: [{ attempt_count: 3, destination_id: 'dest_1', status: 'failed' }],
    has_more: false,
    limit: 25,
    offset: 5,
    total_count: 1,
  })
})

describe('observability delivery history management API', () => {
  it('passes pagination and workspace scope to the owned destination history', async () => {
    const response =
      await handleOpenRouterObservabilityDeliveryHistoryListRequest(
        request('?limit=25&offset=5&workspace_id=workspace_1'),
        'dest_1',
      )

    expect(response.status).toBe(200)
    expect(boundary.getDestination).toHaveBeenCalledWith('user_1', 'dest_1')
    expect(boundary.listHistory).toHaveBeenCalledWith('user_1', {
      destinationId: 'dest_1',
      limit: 25,
      offset: 5,
      workspaceId: 'workspace_1',
    })
    expect(await response.json()).toMatchObject({
      data: [{ attempt_count: 3, destination_id: 'dest_1' }],
      limit: 25,
      offset: 5,
    })
  })

  it('returns the authentication response without touching destination storage', async () => {
    boundary.authenticate.mockResolvedValue(
      Response.json({ error: { code: 'invalid_api_key' } }, { status: 401 }),
    )

    const response =
      await handleOpenRouterObservabilityDeliveryHistoryListRequest(
        request(),
        'dest_1',
      )

    expect(response.status).toBe(401)
    expect(boundary.getDestination).not.toHaveBeenCalled()
    expect(boundary.listHistory).not.toHaveBeenCalled()
  })

  it('requires a management key before reading delivery history', async () => {
    boundary.authenticate.mockResolvedValue({
      canManageKeys: false,
      userId: 'user_1',
    })

    const response =
      await handleOpenRouterObservabilityDeliveryHistoryListRequest(
        request(),
        'dest_1',
      )

    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({
      error: { code: 'management_permission_required' },
    })
    expect(boundary.getDestination).not.toHaveBeenCalled()
    expect(boundary.listHistory).not.toHaveBeenCalled()
  })

  it.each([
    ['unknown destination', null, ''],
    [
      'destination outside the requested workspace',
      { data: { id: 'dest_1', workspace_id: 'workspace_2' } },
      '?workspace_id=workspace_1',
    ],
  ])('returns 404 for an %s', async (_label, destination, search) => {
    boundary.getDestination.mockResolvedValue(destination)

    const response =
      await handleOpenRouterObservabilityDeliveryHistoryListRequest(
        request(search),
        'dest_1',
      )

    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({
      error: { code: 'observability_destination_not_found' },
    })
    expect(boundary.listHistory).not.toHaveBeenCalled()
  })

  it('returns a fixed safe error when history storage is unavailable', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    boundary.listHistory.mockRejectedValue(new Error('secret database fixture'))

    const response =
      await handleOpenRouterObservabilityDeliveryHistoryListRequest(
        request(),
        'dest_1',
      )

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({
      error: {
        code: 'observability_delivery_history_unavailable',
        message: 'Observability delivery history is temporarily unavailable.',
        type: 'api_error',
      },
    })
    expect(warn).toHaveBeenCalledWith(
      'Observability delivery history lookup failed.',
    )
    expect(JSON.stringify(warn.mock.calls)).not.toContain(
      'secret database fixture',
    )
  })
})
