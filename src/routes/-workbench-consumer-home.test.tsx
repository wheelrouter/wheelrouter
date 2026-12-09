import { beforeEach, describe, expect, it, vi } from 'vitest'

const fixtures = vi.hoisted(() => ({
  redirect: vi.fn((input: unknown) => input),
  session: vi.fn(),
}))
vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: object) => ({ options }),
  redirect: fixtures.redirect,
}))
vi.mock('#/lib/session', () => ({ getCurrentSession: fixtures.session }))

import { Route } from './workbench'

beforeEach(() => vi.clearAllMocks())
describe('legacy Workbench entry', () => {
  const beforeLoad = Route.options.beforeLoad as (context: { location: { search: object } }) => Promise<never>
  it('still requires authentication', async () => {
    fixtures.session.mockResolvedValueOnce(null)
    await expect(beforeLoad({ location: { search: {} } })).rejects.toEqual({ to: '/login' })
  })
  it('redirects to Activity, preserving locale and workspace search context', async () => {
    fixtures.session.mockResolvedValueOnce({ user: { id: 'user-1' } })
    const search = { locale: 'zh-CN', workspace_id: 'workspace-1' }
    await expect(beforeLoad({ location: { search } })).rejects.toEqual({
      to: '/dashboard', hash: 'workspace-activity', search, replace: true,
    })
  })
})
