import { createFileRoute } from '@tanstack/react-router'

import { handleOpenRouterWorkspaceMembersAddRequest } from '#/lib/workspaces-api.server'

export const Route = createFileRoute('/workspaces/$id/members/add')({
  server: {
    handlers: {
      POST: ({ request, params }) =>
        handleOpenRouterWorkspaceMembersAddRequest(request, params.id),
    },
  },
})
