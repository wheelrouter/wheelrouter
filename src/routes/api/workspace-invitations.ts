import { createFileRoute } from '@tanstack/react-router'

import { readJsonObjectBody, unauthorizedResponse } from '#/lib/http-json'

export const Route = createFileRoute('/api/workspace-invitations')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await readSession()
        if (!session) return unauthorizedResponse()
        const workspaceId = new URL(request.url).searchParams.get('workspace_id')
        if (!workspaceId) return invalid('workspace_id is required.')
        const { listOpenRouterWorkspaceInvitesForUser } = await import(
          '#/lib/workspaces.server'
        )
        const result = await listOpenRouterWorkspaceInvitesForUser(
          session.user.id,
          workspaceId,
        )
        if (!result) return unavailableWorkspace()
        if ('error' in result) return invalid(result.error, result.status)
        return Response.json(result)
      },
      POST: async ({ request }) => {
        const session = await readSession()
        if (!session) return unauthorizedResponse()
        const parsed = await readJsonObjectBody<{
          email?: unknown
          role?: unknown
          workspace_id?: unknown
        }>(request)
        if (!parsed.ok) return parsed.response
        if (typeof parsed.body.workspace_id !== 'string') {
          return invalid('workspace_id is required.')
        }
        const { inviteWorkspaceMemberByEmailForUser } = await import(
          '#/lib/workspaces.server'
        )
        const result = await inviteWorkspaceMemberByEmailForUser(
          session.user.id,
          parsed.body.workspace_id,
          parsed.body.email,
          parsed.body.role,
        )
        if (!result) return unavailableWorkspace()
        if ('error' in result) return invalid(result.error, result.status)
        return Response.json(result, { status: 201 })
      },
      DELETE: async ({ request }) => {
        const session = await readSession()
        if (!session) return unauthorizedResponse()
        const parsed = await readJsonObjectBody<{
          invite_id?: unknown
          workspace_id?: unknown
        }>(request)
        if (!parsed.ok) return parsed.response
        if (
          typeof parsed.body.workspace_id !== 'string' ||
          typeof parsed.body.invite_id !== 'string'
        ) {
          return invalid('workspace_id and invite_id are required.')
        }
        const { cancelWorkspaceInviteForUser } = await import(
          '#/lib/workspaces.server'
        )
        const result = await cancelWorkspaceInviteForUser(
          session.user.id,
          parsed.body.workspace_id,
          parsed.body.invite_id,
        )
        if (!result) return unavailableWorkspace()
        if ('error' in result) return invalid(result.error, result.status)
        return Response.json(result)
      },
    },
  },
})

async function readSession() {
  const { readCurrentSession } = await import('#/lib/session.server')
  return readCurrentSession()
}

function invalid(error: string, status = 400) {
  return Response.json({ error }, { status })
}

function unavailableWorkspace() {
  return invalid('Workspace not found.', 404)
}
