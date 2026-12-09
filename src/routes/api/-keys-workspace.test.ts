import { beforeEach, describe, expect, it, vi } from 'vitest'

const readCurrentSession = vi.fn()
const ensureDefaultWorkspaceForUser = vi.fn()
const resolveWorkspaceCapabilityRoleForUser = vi.fn()

vi.mock('#/lib/session.server', () => ({ readCurrentSession }))
vi.mock('#/lib/workspaces.server', () => ({
  ensureDefaultWorkspaceForUser,
  resolveWorkspaceCapabilityRoleForUser,
}))

const { readDashboardWorkspaceScope } = await import('#/routes/api/keys')

beforeEach(() => {
  vi.clearAllMocks()
  readCurrentSession.mockResolvedValue({ user: { id: 'user-a' } })
  ensureDefaultWorkspaceForUser.mockResolvedValue({ id: 'workspace-a' })
  resolveWorkspaceCapabilityRoleForUser.mockImplementation(
    async (userId: string, workspaceId: string) =>
      userId === 'user-a' && workspaceId === 'workspace-a'
        ? { role: 'member', workspaceId: 'workspace-a' }
        : null,
  )
})

describe('Dashboard API key workspace scope', () => {
  it('accepts an accessible explicit workspace and rejects another user workspace', async () => {
    await expect(
      readDashboardWorkspaceScope('workspace-a'),
    ).resolves.toEqual({ ok: true, value: 'workspace-a' })

    const denied = await readDashboardWorkspaceScope('workspace-b')
    expect(denied.ok).toBe(false)
    if (!denied.ok) expect(denied.response.status).toBe(404)
  })

  it('fails closed for an empty explicit workspace', async () => {
    const result = await readDashboardWorkspaceScope('   ')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.response.status).toBe(400)
  })

  it('uses only the authenticated user default when GET omits workspace_id', async () => {
    await expect(
      readDashboardWorkspaceScope(null, 'user-a'),
    ).resolves.toEqual({ ok: true, value: 'workspace-a' })
    expect(ensureDefaultWorkspaceForUser).toHaveBeenCalledWith('user-a')
  })
})
