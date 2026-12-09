import { createFileRoute } from '@tanstack/react-router'

import { handleOpenRouterWorkspaceBudgetsListRequest } from '#/lib/workspaces-api.server'

export const Route = createFileRoute('/workspaces/$id/budgets')({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        handleOpenRouterWorkspaceBudgetsListRequest(request, params.id),
    },
  },
})
