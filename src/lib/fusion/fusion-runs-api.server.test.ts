import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  delete: vi.fn(),
  ensureDefaultWorkspace: vi.fn(),
  get: vi.fn(),
  list: vi.fn(),
  readSession: vi.fn(),
  resolveWorkspace: vi.fn(),
}))

vi.mock('#/lib/session.server', () => ({
  readCurrentSession: mocks.readSession,
}))
vi.mock('#/lib/workspaces.server', () => ({
  ensureDefaultWorkspaceForUser: mocks.ensureDefaultWorkspace,
  resolveWorkspaceRoleForUser: mocks.resolveWorkspace,
}))
vi.mock('#/lib/fusion/fusion-runs.server', () => ({
  createFusionRunForUser: mocks.create,
  deleteFusionRunForUser: mocks.delete,
  getFusionRunForUser: mocks.get,
  listFusionRunsForUser: mocks.list,
}))

const {
  handleFusionRunCreateRequest,
  handleFusionRunDeleteRequest,
  handleFusionRunGetRequest,
  handleFusionRunListRequest,
} = await import('./fusion-runs-api.server')

const run = {
  candidates: [
    { content: 'A', error: null, model: 'openai/gpt-4.1-mini' },
    { content: 'B', error: null, model: 'anthropic/claude-sonnet-4' },
  ],
  createdAt: new Date('2026-09-24T00:00:00.000Z'),
  degradationReason: null,
  fused: { content: 'Fused', error: null, model: 'openai/gpt-4.1' },
  fuserModel: 'openai/gpt-4.1',
  id: 'fusion-run-1',
  preset: 'quality',
  prompt: 'Compare these answers.',
  selectedModels: ['openai/gpt-4.1-mini', 'anthropic/claude-sonnet-4'],
  status: 'completed',
  updatedAt: new Date('2026-09-24T00:00:00.000Z'),
  userId: 'user-1',
  workspaceId: 'workspace-1',
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.readSession.mockResolvedValue({ user: { id: 'user-1' } })
  mocks.ensureDefaultWorkspace.mockResolvedValue({ id: 'workspace-1' })
  mocks.resolveWorkspace.mockResolvedValue({
    role: 'member',
    workspaceId: 'workspace-2',
  })
  mocks.list.mockResolvedValue([run])
  mocks.create.mockResolvedValue(run)
  mocks.get.mockResolvedValue(run)
  mocks.delete.mockResolvedValue(true)
})

describe('Fusion run session API', () => {
  it('requires a cookie session and applies private cache headers to errors', async () => {
    mocks.readSession.mockResolvedValue(null)
    const response = await handleFusionRunListRequest(request())

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({
      code: 'unauthorized',
      error: 'Unauthorized',
    })
    expectPrivate(response)
    expect(mocks.list).not.toHaveBeenCalled()
  })

  it('lists only the signed-in user default workspace scope', async () => {
    const response = await handleFusionRunListRequest(request())

    expect(mocks.ensureDefaultWorkspace).toHaveBeenCalledWith('user-1')
    expect(mocks.resolveWorkspace).not.toHaveBeenCalled()
    expect(mocks.list).toHaveBeenCalledWith({
      userId: 'user-1',
      workspaceId: 'workspace-1',
    })
    expect(await response.json()).toMatchObject({
      object: 'fusion_run_list',
      data: [{ id: 'fusion-run-1' }],
    })
    expectPrivate(response)
  })

  it('resolves explicit workspace membership and hides unavailable scopes', async () => {
    const allowed = await handleFusionRunListRequest(
      request('GET', undefined, '?workspace_id=workspace-2'),
    )
    expect(allowed.status).toBe(200)
    expect(mocks.resolveWorkspace).toHaveBeenCalledWith('user-1', 'workspace-2')
    expect(mocks.list).toHaveBeenCalledWith({
      userId: 'user-1',
      workspaceId: 'workspace-2',
    })

    mocks.resolveWorkspace.mockResolvedValueOnce(null)
    const hidden = await handleFusionRunListRequest(
      request('GET', undefined, '?workspace_id=workspace-private'),
    )
    expect(hidden.status).toBe(404)
    expect(await hidden.json()).toEqual({
      code: 'invalid_request',
      error: 'Workspace is unavailable.',
    })
    expectPrivate(hidden)
  })

  it('requires same-origin create and maps validation failures to 400', async () => {
    const rejected = await handleFusionRunCreateRequest(
      request('POST', createBody(), '', 'https://evil.example'),
    )
    expect(rejected.status).toBe(403)
    expectPrivate(rejected)
    expect(mocks.create).not.toHaveBeenCalled()

    mocks.create.mockResolvedValueOnce({ error: 'invalid_prompt' })
    const invalid = await handleFusionRunCreateRequest(
      request('POST', createBody(), '', 'https://gateway.example'),
    )
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toMatchObject({ code: 'invalid_request' })
    expectPrivate(invalid)
  })

  it('creates a run with server-owned user and workspace scope', async () => {
    const response = await handleFusionRunCreateRequest(
      request('POST', createBody(), '', 'https://gateway.example'),
    )

    expect(response.status).toBe(201)
    expect(mocks.create).toHaveBeenCalledWith({
      ...createBody(),
      userId: 'user-1',
      workspaceId: 'workspace-1',
    })
    expect(await response.json()).toMatchObject({
      object: 'fusion_run',
      data: { id: 'fusion-run-1' },
    })
    expectPrivate(response)
  })

  it('rejects non-object JSON with stable private validation errors', async () => {
    const response = await handleFusionRunCreateRequest(
      request('POST', [], '', 'https://gateway.example'),
    )
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      code: 'invalid_request',
      error: 'Request body must be a JSON object.',
    })
    expectPrivate(response)
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('gets only a scoped item and returns a private 404 for missing rows', async () => {
    const found = await handleFusionRunGetRequest(request(), 'fusion-run-1')
    expect(found.status).toBe(200)
    expect(mocks.get).toHaveBeenCalledWith({
      id: 'fusion-run-1',
      userId: 'user-1',
      workspaceId: 'workspace-1',
    })

    mocks.get.mockResolvedValueOnce(null)
    const missing = await handleFusionRunGetRequest(request(), 'fusion-private')
    expect(missing.status).toBe(404)
    expect(await missing.json()).toEqual({
      code: 'invalid_request',
      error: 'Fusion run not found.',
    })
    expectPrivate(missing)
  })

  it('requires same-origin delete and returns a scoped receipt', async () => {
    const rejected = await handleFusionRunDeleteRequest(
      request('DELETE', undefined, '', 'https://evil.example'),
      'fusion-run-1',
    )
    expect(rejected.status).toBe(403)
    expect(mocks.delete).not.toHaveBeenCalled()

    const deleted = await handleFusionRunDeleteRequest(
      request('DELETE', undefined, '', 'https://gateway.example'),
      'fusion-run-1',
    )
    expect(mocks.delete).toHaveBeenCalledWith({
      id: 'fusion-run-1',
      userId: 'user-1',
      workspaceId: 'workspace-1',
    })
    expect(await deleted.json()).toEqual({
      deleted: true,
      id: 'fusion-run-1',
      object: 'fusion_run_delete_receipt',
    })
    expectPrivate(deleted)

    mocks.delete.mockResolvedValueOnce(false)
    const missing = await handleFusionRunDeleteRequest(
      request('DELETE', undefined, '', 'https://gateway.example'),
      'fusion-private',
    )
    expect(missing.status).toBe(404)
    expect(await missing.json()).toMatchObject({ code: 'invalid_request' })
    expectPrivate(missing)
  })

  it('returns a fixed private 503 without leaking backend errors', async () => {
    mocks.list.mockRejectedValue(new Error('postgres://secret@internal'))
    const response = await handleFusionRunListRequest(request())
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({
      code: 'invalid_request',
      error: 'Fusion run storage is unavailable.',
    })
    expectPrivate(response)
  })
})

function request(
  method = 'GET',
  body?: unknown,
  search = '',
  origin?: string,
) {
  return new Request(`https://gateway.example/api/fusion/runs${search}`, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(origin ? { origin } : {}),
    },
    method,
  })
}

function createBody() {
  return {
    candidates: run.candidates,
    degradationReason: null,
    fused: run.fused,
    fuserModel: run.fuserModel,
    preset: run.preset,
    prompt: run.prompt,
    selectedModels: run.selectedModels,
    status: run.status,
  }
}

function expectPrivate(response: Response) {
  expect(response.headers.get('cache-control')).toBe('private, no-store')
  expect(response.headers.get('vary')).toBe('Cookie')
}
