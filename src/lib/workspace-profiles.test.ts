import { readFileSync } from 'node:fs'

import { beforeEach, describe, expect, it, vi } from 'vitest'

const serverFnMocks = vi.hoisted(() => ({
  options: [] as unknown[],
}))

const sessionMocks = vi.hoisted(() => ({
  readCurrentSession: vi.fn(),
}))

const headerMocks = vi.hoisted(() => ({
  setResponseHeader: vi.fn(),
}))

const workspaceMocks = vi.hoisted(() => ({
  ensureDefaultWorkspaceForUser: vi.fn(),
  getOpenRouterWorkspaceProfileForUser: vi.fn(),
  listOpenRouterWorkspaceProfilesForUser: vi.fn(),
  listOpenRouterWorkspacesForUser: vi.fn(),
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: (options: unknown) => {
    serverFnMocks.options.push(options)
    let validate = (input: unknown) => input
    const builder = {
      handler: (
        handler: (options: { data: unknown }) => Promise<unknown>,
      ) =>
        async (options: { data: unknown }) =>
          handler({ data: validate(options.data) }),
      validator: (validator: (input: unknown) => unknown) => {
        validate = validator
        return builder
      },
    }
    return builder
  },
}))

vi.mock('@tanstack/react-start/server', () => headerMocks)
vi.mock('#/lib/session.server', () => sessionMocks)
vi.mock('#/lib/workspaces.server', () => workspaceMocks)

const { getWorkspaceProfile, listWorkspaceProfiles } = await import(
  '#/lib/workspace-profiles'
)

type WorkspaceProfileServerFunction = (options: {
  data: unknown
}) => Promise<unknown>

const invoke = (serverFunction: unknown, data: unknown) =>
  (serverFunction as WorkspaceProfileServerFunction)({ data })

describe('Workspace profile server-function facades', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionMocks.readCurrentSession.mockResolvedValue({
      user: { id: 'user-123' },
    })
    workspaceMocks.getOpenRouterWorkspaceProfileForUser.mockResolvedValue({
      data: { id: 'workspace-1', name: 'Workspace One' },
    })
    workspaceMocks.listOpenRouterWorkspaceProfilesForUser.mockResolvedValue({
      data: [],
      has_more: false,
      limit: 100,
      offset: 0,
      total_count: 0,
    })
  })

  it('exports two GET createServerFn facades', () => {
    expect(serverFnMocks.options).toEqual([
      { method: 'GET' },
      { method: 'GET' },
    ])
  })

  it.each([
    ['getWorkspaceProfile', getWorkspaceProfile, { workspaceId: 'workspace-1' }],
    ['listWorkspaceProfiles', listWorkspaceProfiles, { limit: 25, offset: 10 }],
  ])('%s rejects unauthenticated callers with 401', async (_name, fn, data) => {
    sessionMocks.readCurrentSession.mockResolvedValueOnce(null)

    const error = await invoke(fn, data).catch((caught) => caught as Response)
    expect(error).toMatchObject({ status: 401 })
    expect((error as Response).headers.get('Cache-Control')).toBe(
      'private, no-store',
    )
    expect(
      workspaceMocks.getOpenRouterWorkspaceProfileForUser,
    ).not.toHaveBeenCalled()
    expect(
      workspaceMocks.listOpenRouterWorkspaceProfilesForUser,
    ).not.toHaveBeenCalled()
  })

  it.each([
    ['getWorkspaceProfile', getWorkspaceProfile, { workspaceId: 'workspace-1' }],
    ['listWorkspaceProfiles', listWorkspaceProfiles, { limit: 25, offset: 10 }],
  ])('%s marks authenticated responses private and uncacheable', async (
    _name,
    fn,
    data,
  ) => {
    await invoke(fn, data)

    expect(headerMocks.setResponseHeader).toHaveBeenCalledWith(
      'Cache-Control',
      'private, no-store',
    )
  })

  it('forwards only the validated workspace id to the profile reader', async () => {
    await invoke(getWorkspaceProfile, {
      ignored: 'not-forwarded',
      workspaceId: ' workspace-1 ',
    })

    expect(
      workspaceMocks.getOpenRouterWorkspaceProfileForUser,
    ).toHaveBeenCalledOnce()
    expect(
      workspaceMocks.getOpenRouterWorkspaceProfileForUser,
    ).toHaveBeenCalledWith('user-123', 'workspace-1')
    expect(
      workspaceMocks.listOpenRouterWorkspaceProfilesForUser,
    ).not.toHaveBeenCalled()
  })

  it('returns a private non-enumerating 404 when the profile is hidden', async () => {
    workspaceMocks.getOpenRouterWorkspaceProfileForUser.mockResolvedValueOnce(
      null,
    )

    const error = await invoke(getWorkspaceProfile, {
      workspaceId: 'workspace-hidden',
    }).catch((caught) => caught as Response)

    expect(error).toMatchObject({ status: 404 })
    expect((error as Response).headers.get('Cache-Control')).toBe(
      'private, no-store',
    )
  })

  it('forwards only bounded limit and offset fields to the profile-list reader', async () => {
    await invoke(listWorkspaceProfiles, {
      ignored: 'not-forwarded',
      limit: 100,
      offset: 0,
      workspaceId: 'not-forwarded',
    })

    expect(
      workspaceMocks.listOpenRouterWorkspaceProfilesForUser,
    ).toHaveBeenCalledOnce()
    expect(
      workspaceMocks.listOpenRouterWorkspaceProfilesForUser,
    ).toHaveBeenCalledWith('user-123', { limit: 100, offset: 0 })
    expect(
      workspaceMocks.getOpenRouterWorkspaceProfileForUser,
    ).not.toHaveBeenCalled()
  })

  it('normalizes malformed pagination without forwarding extra fields', async () => {
    await invoke(listWorkspaceProfiles, {
      limit: 999,
      offset: -4,
      workspaceId: 'not-forwarded',
    })

    expect(
      workspaceMocks.listOpenRouterWorkspaceProfilesForUser,
    ).toHaveBeenCalledWith('user-123', { limit: 100, offset: 0 })
  })

  it('maps malformed lookup input to the same private 404 without a read', async () => {
    const error = await invoke(getWorkspaceProfile, {
      workspaceId: ' '.repeat(121),
    }).catch((caught) => caught as Response)

    expect(error).toMatchObject({ status: 404 })
    expect((error as Response).headers.get('Cache-Control')).toBe(
      'private, no-store',
    )
    expect(
      workspaceMocks.getOpenRouterWorkspaceProfileForUser,
    ).not.toHaveBeenCalled()
  })

  it('does not import or call default creation or the full Workspace list', async () => {
    const source = readFileSync(
      new URL('./workspace-profiles.ts', import.meta.url),
      'utf8',
    )

    expect(source).not.toContain('ensureDefaultWorkspaceForUser')
    expect(source).not.toContain('listOpenRouterWorkspacesForUser')

    await invoke(getWorkspaceProfile, { workspaceId: 'workspace-1' })
    await invoke(listWorkspaceProfiles, { limit: 10, offset: 0 })

    expect(workspaceMocks.ensureDefaultWorkspaceForUser).not.toHaveBeenCalled()
    expect(workspaceMocks.listOpenRouterWorkspacesForUser).not.toHaveBeenCalled()
  })
})
