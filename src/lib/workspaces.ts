import { createServerFn } from '@tanstack/react-start'

export type WorkspaceAssignableRole = 'admin' | 'member' | 'viewer'

export const listWorkspaces = createServerFn({ method: 'GET' }).handler(async () => {
  const { readCurrentSession } = await import('#/lib/session.server')
  const { ensureDefaultWorkspaceForUser, listOpenRouterWorkspacesForUser } =
    await import('#/lib/workspaces.server')
  const session = await readCurrentSession()

  if (!session) {
    throw new Response('Unauthorized', { status: 401 })
  }

  // The dashboard treats API key workspace assignment as a first-class billing
  // control, so every signed-in account should have at least one selectable
  // workspace before keys are created.
  await ensureDefaultWorkspaceForUser(session.user.id)

  return listOpenRouterWorkspacesForUser(session.user.id, { limit: 100 })
})

export const listWorkspaceMembers = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { readCurrentSession } = await import('#/lib/session.server')
    const {
      ensureDefaultWorkspaceForUser,
      listOpenRouterWorkspaceMembersForUser,
      listOpenRouterWorkspacesForUser,
    } = await import('#/lib/workspaces.server')
    const session = await readCurrentSession()

    if (!session) {
      throw new Response('Unauthorized', { status: 401 })
    }

    await ensureDefaultWorkspaceForUser(session.user.id)
    const workspaces = await listOpenRouterWorkspacesForUser(session.user.id, {
      limit: 100,
    })
    const data = await Promise.all(
      workspaces.data.map(async (workspace) => {
        const members = await listOpenRouterWorkspaceMembersForUser(
          session.user.id,
          workspace.id,
        )

        return {
          members: members?.data ?? [],
          total_count: members?.total_count ?? 0,
          workspace_id: workspace.id,
        }
      }),
    )

    return { data }
  },
)

export const listWorkspaceInvites = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { readCurrentSession } = await import('#/lib/session.server')
    const {
      ensureDefaultWorkspaceForUser,
      listOpenRouterWorkspaceInvitesForUser,
      listOpenRouterWorkspacesForUser,
    } = await import('#/lib/workspaces.server')
    const session = await readCurrentSession()

    if (!session) {
      throw new Response('Unauthorized', { status: 401 })
    }

    await ensureDefaultWorkspaceForUser(session.user.id)
    const workspaces = await listOpenRouterWorkspacesForUser(session.user.id, {
      limit: 100,
    })
    const data = await Promise.all(
      workspaces.data.map(async (workspace) => {
        const invites = await listOpenRouterWorkspaceInvitesForUser(
          session.user.id,
          workspace.id,
        )

        if (invites && 'error' in invites) {
          if (invites.status === 403) {
            return {
              invites: [],
              total_count: 0,
              workspace_id: workspace.id,
            }
          }

          throw new Response(invites.error, { status: invites.status ?? 400 })
        }

        return {
          invites: invites?.data ?? [],
          total_count: invites?.total_count ?? 0,
          workspace_id: workspace.id,
        }
      }),
    )

    return { data }
  },
)

export const inviteWorkspaceMember = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      email: string
      role: WorkspaceAssignableRole
      workspaceId: string
    }) =>
      input,
  )
  .handler(async ({ data }) => {
    const { readCurrentSession } = await import('#/lib/session.server')
    const { inviteWorkspaceMemberByEmailForUser } = await import(
      '#/lib/workspaces.server'
    )
    const session = await readCurrentSession()

    if (!session) {
      throw new Response('Unauthorized', { status: 401 })
    }

    const result = await inviteWorkspaceMemberByEmailForUser(
      session.user.id,
      data.workspaceId,
      data.email,
      data.role,
    )

    if (!result) {
      throw new Response('Workspace not found', { status: 404 })
    }

    if ('error' in result) {
      throw new Response(result.error, { status: result.status ?? 400 })
    }

    return result
  })

export const removeWorkspaceMember = createServerFn({ method: 'POST' })
  .validator((input: { memberUserId: string; workspaceId: string }) => input)
  .handler(async ({ data }) => {
    const { readCurrentSession } = await import('#/lib/session.server')
    const { removeOpenRouterWorkspaceMembersForUser } = await import(
      '#/lib/workspaces.server'
    )
    const session = await readCurrentSession()

    if (!session) {
      throw new Response('Unauthorized', { status: 401 })
    }

    const result = await removeOpenRouterWorkspaceMembersForUser(
      session.user.id,
      data.workspaceId,
      [data.memberUserId],
      { actorApiKeyId: null },
    )

    if (!result) {
      throw new Response('Workspace not found', { status: 404 })
    }

    if ('error' in result) {
      throw new Response(result.error, { status: result.status ?? 400 })
    }

    return result
  })

export const updateWorkspaceMemberRole = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      memberUserId: string
      role: WorkspaceAssignableRole
      workspaceId: string
    }) => input,
  )
  .handler(async ({ data }) => {
    const { readCurrentSession } = await import('#/lib/session.server')
    const { updateOpenRouterWorkspaceMemberRoleForUser } = await import(
      '#/lib/workspaces.server'
    )
    const session = await readCurrentSession()

    if (!session) {
      throw new Response('Unauthorized', { status: 401 })
    }

    const result = await updateOpenRouterWorkspaceMemberRoleForUser(
      session.user.id,
      data.workspaceId,
      data.memberUserId,
      data.role,
      { actorApiKeyId: null },
    )

    if (!result) {
      throw new Response('Workspace not found', { status: 404 })
    }

    if ('error' in result) {
      throw new Response(result.error, { status: result.status ?? 400 })
    }

    return result.data
  })

export const cancelWorkspaceInvite = createServerFn({ method: 'POST' })
  .validator((input: { inviteId: string; workspaceId: string }) => input)
  .handler(async ({ data }) => {
    const { readCurrentSession } = await import('#/lib/session.server')
    const { cancelWorkspaceInviteForUser } = await import(
      '#/lib/workspaces.server'
    )
    const session = await readCurrentSession()

    if (!session) {
      throw new Response('Unauthorized', { status: 401 })
    }

    const result = await cancelWorkspaceInviteForUser(
      session.user.id,
      data.workspaceId,
      data.inviteId,
    )

    if (!result) {
      throw new Response('Workspace not found', { status: 404 })
    }

    if ('error' in result) {
      throw new Response(result.error, { status: result.status ?? 400 })
    }

    return result
  })

export const respondToWorkspaceInvite = createServerFn({ method: 'POST' })
  .validator(
    (input: { decision: 'accept' | 'reject'; token: string }) => input,
  )
  .handler(async ({ data }) => {
    const { readCurrentSession } = await import('#/lib/session.server')
    const { decideWorkspaceInviteForUser } = await import(
      '#/lib/workspaces.server'
    )
    const session = await readCurrentSession()
    if (!session) {
      throw new Response('Sign in to respond to this invitation.', {
        status: 401,
      })
    }
    const result = await decideWorkspaceInviteForUser(
      session.user.id,
      session.user.email,
      data.token,
      data.decision,
    )
    if ('error' in result) {
      throw new Response(result.error, { status: result.status })
    }
    return result
  })

export const updateWorkspace = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      id: string
      name?: string
      description?: string
      is_observability_io_logging_enabled?: boolean
      is_observability_broadcast_enabled?: boolean
      is_data_discount_logging_enabled?: boolean
      default_provider_sort?: string | null
      default_text_model?: string | null
    }) => input,
  )
  .handler(async ({ data }) => {
    const { readCurrentSession } = await import('#/lib/session.server')
    const { updateOpenRouterWorkspaceForUser } = await import(
      '#/lib/workspaces.server'
    )
    const session = await readCurrentSession()

    if (!session) {
      throw new Response('Unauthorized', { status: 401 })
    }

    const result = await updateOpenRouterWorkspaceForUser(session.user.id, data.id, {
      name: data.name,
      description: data.description,
      is_observability_io_logging_enabled:
        data.is_observability_io_logging_enabled,
      is_observability_broadcast_enabled:
        data.is_observability_broadcast_enabled,
      is_data_discount_logging_enabled: data.is_data_discount_logging_enabled,
      default_provider_sort: data.default_provider_sort,
      default_text_model: data.default_text_model,
    })

    if (!result) {
      throw new Response('Workspace not found', { status: 404 })
    }

    if ('error' in result) {
      throw new Response(result.error, { status: result.status ?? 400 })
    }

    return result.data
  })

export const updateWorkspaceBudget = createServerFn({ method: 'POST' })
  .validator((input: { id: string; monthlyBudgetUsd: string }) => input)
  .handler(async ({ data }) => {
    const { readCurrentSession } = await import('#/lib/session.server')
    const { updateWorkspaceBudgetForUser } = await import(
      '#/lib/workspaces.server'
    )
    const session = await readCurrentSession()

    if (!session) {
      throw new Response('Unauthorized', { status: 401 })
    }

    const result = await updateWorkspaceBudgetForUser(session.user.id, data.id, {
      monthlyBudgetUsd: data.monthlyBudgetUsd,
    })

    if (!result) {
      throw new Response('Workspace not found', { status: 404 })
    }

    return result.data
  })
