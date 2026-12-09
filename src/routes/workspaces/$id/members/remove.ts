import { createFileRoute } from '@tanstack/react-router'

import { handleOpenRouterWorkspaceMembersRemoveRequest } from '#/lib/workspaces-api.server'

export const Route = createFileRoute('/workspaces/$id/members/remove')({
  server: {
    handlers: {
      POST: ({ request, params }) =>
        handleOpenRouterWorkspaceMembersRemoveRequest(request, params.id),
    },
  },
})
