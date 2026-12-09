import { beforeEach, describe, expect, it, vi } from 'vitest'

const boundary = vi.hoisted(() => ({
  authenticate: vi.fn(),
  getWorkspace: vi.fn(),
  listAuditEvents: vi.fn(),
  openAIError: vi.fn(
    (message: string, status: number, code: string, type: string) =>
      Response.json({ error: { code, message, type } }, { status }),
  ),
}))

vi.mock('#/lib/openai-compatible', () => ({
  authenticateApiRequest: boundary.authenticate,
  openAIError: boundary.openAIError,
}))
vi.mock('#/lib/workspaces.server', () => ({
  getOpenRouterWorkspaceForUser: boundary.getWorkspace,
}))
vi.mock('#/lib/observability-destination-audit.server', () => ({
  listObservabilityDestinationAuditEvents: boundary.listAuditEvents,
}))

const { handleOpenRouterObservabilityDestinationAuditEventsListRequest } =
  await import('./observability-destinations-api.server')

function request(search = '') {
  return new Request(
    `https://gateway.example/observability/destination-audit-events${search}`,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  boundary.authenticate.mockResolvedValue({
    canManageKeys: true,
    userId: 'user_1',
  })
  boundary.getWorkspace.mockResolvedValue({
    data: { id: 'workspace_1' },
  })
  boundary.listAuditEvents.mockResolvedValue({
    data: [
      {
        action: 'created',
        actor_user_id: 'user_1',
        destination_id: 'destination_1',
        occurred_at: '2026-09-24T12:00:00.000Z',
      },
    ],
    has_more: false,
    limit: 20,
    object: 'observability_destination_audit_events',
    offset: 5,
    total_count: 1,
  })
})

describe('observability destination audit management API', () => {
  it('authenticates, checks workspace membership, and returns the safe projection', async () => {
    const response =
      await handleOpenRouterObservabilityDestinationAuditEventsListRequest(
        request('?workspace_id=workspace_1&limit=20&offset=5'),
      )

    expect(response.status).toBe(200)
    expect(boundary.getWorkspace).toHaveBeenCalledWith(
      'user_1',
      'workspace_1',
    )
    expect(boundary.listAuditEvents).toHaveBeenCalledWith({
      limit: 20,
      offset: 5,
      workspaceId: 'workspace_1',
    })
    expect(await response.json()).toEqual({
      data: [
        {
          action: 'created',
          actor_user_id: 'user_1',
          destination_id: 'destination_1',
          occurred_at: '2026-09-24T12:00:00.000Z',
        },
      ],
      has_more: false,
      limit: 20,
      object: 'observability_destination_audit_events',
      offset: 5,
      total_count: 1,
    })
  })

  it('passes trimmed destination and valid action filters to storage', async () => {
    const response =
      await handleOpenRouterObservabilityDestinationAuditEventsListRequest(
        request(
          '?workspace_id=workspace_1&destination_id=%20destination_1%20&action=disabled',
        ),
      )

    expect(response.status).toBe(200)
    expect(boundary.listAuditEvents).toHaveBeenCalledWith({
      action: 'disabled',
      destinationId: 'destination_1',
      workspaceId: 'workspace_1',
    })
  })

  it('omits absent pagination so storage defaults remain authoritative', async () => {
    const response =
      await handleOpenRouterObservabilityDestinationAuditEventsListRequest(
        request('?workspace_id=workspace_1'),
      )

    expect(response.status).toBe(200)
    expect(boundary.listAuditEvents).toHaveBeenCalledWith({
      workspaceId: 'workspace_1',
    })
  })

  it('returns the authentication response without reading workspaces', async () => {
    boundary.authenticate.mockResolvedValue(
      Response.json({ error: { code: 'invalid_api_key' } }, { status: 401 }),
    )

    const response =
      await handleOpenRouterObservabilityDestinationAuditEventsListRequest(
        request('?workspace_id=workspace_1'),
      )

    expect(response.status).toBe(401)
    expect(boundary.getWorkspace).not.toHaveBeenCalled()
    expect(boundary.listAuditEvents).not.toHaveBeenCalled()
  })

  it('requires a management key', async () => {
    boundary.authenticate.mockResolvedValue({
      canManageKeys: false,
      userId: 'user_1',
    })

    const response =
      await handleOpenRouterObservabilityDestinationAuditEventsListRequest(
        request('?workspace_id=workspace_1'),
      )

    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({
      error: { code: 'management_permission_required' },
    })
    expect(boundary.getWorkspace).not.toHaveBeenCalled()
  })

  it.each([
    ['', 'missing workspace'],
    ['?workspace_id=', 'empty workspace'],
    ['?workspace_id=%20%20', 'blank workspace'],
    ['?workspace_id=workspace_1&limit=', 'empty limit'],
    ['?workspace_id=workspace_1&limit=0', 'zero limit'],
    ['?workspace_id=workspace_1&limit=101', 'oversized limit'],
    ['?workspace_id=workspace_1&limit=1.5', 'fractional limit'],
    ['?workspace_id=workspace_1&limit=1e1', 'exponential limit'],
    ['?workspace_id=workspace_1&offset=', 'empty offset'],
    ['?workspace_id=workspace_1&offset=-1', 'negative offset'],
    ['?workspace_id=workspace_1&offset=1.5', 'fractional offset'],
    [
      '?workspace_id=workspace_1&destination_id=',
      'empty destination filter',
    ],
    [
      '?workspace_id=workspace_1&destination_id=%20%20',
      'blank destination filter',
    ],
    ['?workspace_id=workspace_1&action=updated', 'invalid action filter'],
    ['?workspace_id=workspace_1&action=', 'empty action filter'],
    ['?workspace_id=workspace_1&secret=private', 'unknown query filter'],
    [
      '?workspace_id=workspace_1&destination_id=one&destination_id=two',
      'duplicate destination filter',
    ],
    [
      '?workspace_id=workspace_1&action=created&action=deleted',
      'duplicate action filter',
    ],
  ])('returns a fixed 400 for %s (%s)', async (search) => {
    const response =
      await handleOpenRouterObservabilityDestinationAuditEventsListRequest(
        request(search),
      )

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      error: {
        code: 'observability_destination_audit_invalid',
        message:
          'Valid filters require one non-empty workspace_id, optional non-empty destination_id, action created|enabled|disabled|deleted, and valid pagination.',
        type: 'invalid_request_error',
      },
    })
    expect(boundary.getWorkspace).not.toHaveBeenCalled()
    expect(boundary.listAuditEvents).not.toHaveBeenCalled()
  })

  it('returns a fixed 404 when the workspace is outside the user scope', async () => {
    boundary.getWorkspace.mockResolvedValue(null)

    const response =
      await handleOpenRouterObservabilityDestinationAuditEventsListRequest(
        request('?workspace_id=workspace_1'),
      )

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({
      error: {
        code: 'workspace_not_found',
        message: 'Workspace not found.',
        type: 'invalid_request_error',
      },
    })
    expect(boundary.listAuditEvents).not.toHaveBeenCalled()
  })

  it('returns a fixed safe 500 and never logs the underlying error', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    boundary.listAuditEvents.mockRejectedValue(
      new Error('database secret and raw query'),
    )

    const response =
      await handleOpenRouterObservabilityDestinationAuditEventsListRequest(
        request('?workspace_id=workspace_1'),
      )

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({
      error: {
        code: 'observability_destination_audit_unavailable',
        message:
          'Observability destination audit history is temporarily unavailable.',
        type: 'api_error',
      },
    })
    expect(warn).toHaveBeenCalledWith(
      'Observability destination audit lookup failed.',
    )
    expect(JSON.stringify(warn.mock.calls)).not.toContain(
      'database secret and raw query',
    )
  })
})
