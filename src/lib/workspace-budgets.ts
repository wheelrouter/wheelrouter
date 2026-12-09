import { createServerFn } from '@tanstack/react-start'

export const saveWorkspaceBudget = createServerFn({ method: 'POST' })
  .validator((input: { workspaceId: string; interval: 'daily' | 'weekly' | 'monthly' | 'lifetime'; limitUsd: number | null }) => {
    if (!input.workspaceId || !['daily','weekly','monthly','lifetime'].includes(input.interval) || (input.limitUsd !== null && (!Number.isFinite(input.limitUsd) || input.limitUsd < 0))) throw new Error('Invalid budget')
    return input
  })
  .handler(async ({ data }) => {
    const { readCurrentSession } = await import('#/lib/session.server')
    const session = await readCurrentSession()
    if (!session) throw new Response('Unauthorized', { status: 401 })
    const { upsertOpenRouterWorkspaceBudgetForUser, getOpenRouterWorkspaceForUser } = await import('#/lib/workspaces.server')
    const result = await upsertOpenRouterWorkspaceBudgetForUser(session.user.id, data.workspaceId, data.interval, { limit_usd: data.limitUsd })
    if (!result) throw new Response('Workspace not found', { status: 404 })
    if ('error' in result) throw new Error(result.error)
    return getOpenRouterWorkspaceForUser(session.user.id, data.workspaceId)
  })
