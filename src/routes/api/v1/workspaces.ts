import { createFileRoute } from '@tanstack/react-router'

import {
  handleOpenRouterWorkspaceCreateRequest,
  handleOpenRouterWorkspacesListRequest,
} from '#/lib/workspaces-api.server'

export const Route = createFileRoute('/api/v1/workspaces')({
  server: {
    handlers: {
      GET: ({ request }) => handleOpenRouterWorkspacesListRequest(request),
      POST: ({ request }) => handleOpenRouterWorkspaceCreateRequest(request),
    },
  },
})
