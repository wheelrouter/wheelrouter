import { createFileRoute } from '@tanstack/react-router'

import { handleOpenRouterWorkspaceMembersListRequest } from '#/lib/workspaces-api.server'

export const Route = createFileRoute('/workspaces/$id/members')({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        handleOpenRouterWorkspaceMembersListRequest(request, params.id),
    },
  },
})
