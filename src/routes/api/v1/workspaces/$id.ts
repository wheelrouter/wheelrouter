import { createFileRoute } from '@tanstack/react-router'

import {
  handleOpenRouterWorkspaceDeleteRequest,
  handleOpenRouterWorkspaceGetRequest,
  handleOpenRouterWorkspaceUpdateRequest,
} from '#/lib/workspaces-api.server'

export const Route = createFileRoute('/api/v1/workspaces/$id')({
  server: {
    handlers: {
      DELETE: ({ request, params }) =>
        handleOpenRouterWorkspaceDeleteRequest(request, params.id),
      GET: ({ request, params }) =>
        handleOpenRouterWorkspaceGetRequest(request, params.id),
      PATCH: ({ request, params }) =>
        handleOpenRouterWorkspaceUpdateRequest(request, params.id),
    },
  },
})
