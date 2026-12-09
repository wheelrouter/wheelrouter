import { beforeEach, describe, expect, it, vi } from 'vitest'

const boundary = vi.hoisted(() => ({
  createPreflight: vi.fn(async () => ({ providers: [] })),
  get: undefined as
    | undefined
    | ((input: { request: Request }) => Promise<Response>),
  listCredentials: vi.fn(async () => []),
  findCredentials: vi.fn(async (): Promise<Array<{
    apiKey: string
    id: string
    isFallback: boolean
    label: string
    sortOrder: number
  }>> => []),
  firstPartyKeyHash: vi.fn(() => 'first-party-key-hash'),
  resolveWorkspace: vi.fn(
    async (_userId: string, workspaceId: string) =>
      workspaceId === 'workspace-a'
        ? { workspaceId, role: 'member' as const }
        : null,
  ),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () =>
    (options: {
      server: { handlers: { GET: NonNullable<typeof boundary.get> } }
    }) => {
      boundary.get = options.server.handlers.GET
      return options
    },
}))
vi.mock('#/lib/byok.server', () => ({
  listProviderCredentialsForUser: boundary.listCredentials,
  findByokCredentialsForRoute: boundary.findCredentials,
}))
vi.mock('#/lib/chat-key.server', () => ({
  deriveFirstPartyChatKeyHashForUser: boundary.firstPartyKeyHash,
}))
vi.mock('#/lib/provider-runtime-preflight.server', () => ({
  createProviderRuntimePreflight: boundary.createPreflight,
}))
vi.mock('#/lib/session.server', () => ({
  readCurrentSession: async () => ({ user: { id: 'user-a' } }),
}))
vi.mock('#/lib/workspaces.server', () => ({
  ensureDefaultWorkspaceForUser: async () => ({ id: 'workspace-default' }),
  resolveWorkspaceRoleForUser: boundary.resolveWorkspace,
}))

import '#/routes/api/providers/preflight'

beforeEach(() => vi.clearAllMocks())

describe('provider preflight workspace isolation', () => {
  it('filters BYOK readiness to an accessible workspace', async () => {
    boundary.findCredentials.mockResolvedValueOnce([
      { apiKey: 'secret', id: 'credential-a', isFallback: false, label: 'key', sortOrder: 0 },
    ])
    const response = await boundary.get!({
      request: new Request(
        'http://localhost/api/providers/preflight?model=openai%2Fgpt&provider=openai&workspace_id=workspace-a',
      ),
    })
    expect(response.status).toBe(200)
    expect(boundary.resolveWorkspace).toHaveBeenCalledWith(
      'user-a',
      'workspace-a',
    )
    expect(boundary.findCredentials).toHaveBeenCalledWith({
      apiKeyHash: 'first-party-key-hash',
      modelId: 'openai/gpt',
      provider: 'openai',
      userId: 'user-a',
      workspaceId: 'workspace-a',
    })
    expect(boundary.createPreflight).toHaveBeenCalledWith(
      expect.objectContaining({ configuredByokProviders: ['openai'] }),
    )
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('vary')).toBe('Cookie')
  })

  it('does not reveal or inspect credentials for another workspace', async () => {
    const response = await boundary.get!({
      request: new Request(
        'http://localhost/api/providers/preflight?model=openai%2Fgpt&provider=openai&workspace_id=workspace-b',
      ),
    })
    expect(response.status).toBe(404)
    expect(boundary.findCredentials).not.toHaveBeenCalled()
    expect(boundary.createPreflight).not.toHaveBeenCalled()
  })

  it('rejects an explicitly blank workspace instead of using the default', async () => {
    const response = await boundary.get!({
      request: new Request(
        'http://localhost/api/providers/preflight?model=openai%2Fgpt&provider=openai&workspace_id=%20',
      ),
    })
    expect(response.status).toBe(404)
    expect(boundary.findCredentials).not.toHaveBeenCalled()
    expect(boundary.createPreflight).not.toHaveBeenCalled()
  })
})
