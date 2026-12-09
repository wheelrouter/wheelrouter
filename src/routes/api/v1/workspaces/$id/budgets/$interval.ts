import { createFileRoute } from '@tanstack/react-router'

import {
  handleOpenRouterWorkspaceBudgetDeleteRequest,
  handleOpenRouterWorkspaceBudgetUpsertRequest,
} from '#/lib/workspaces-api.server'

export const Route = createFileRoute(
  '/api/v1/workspaces/$id/budgets/$interval',
)({
  server: {
    handlers: {
      DELETE: ({ request, params }) =>
        handleOpenRouterWorkspaceBudgetDeleteRequest(
          request,
          params.id,
          params.interval,
        ),
      PUT: ({ request, params }) =>
        handleOpenRouterWorkspaceBudgetUpsertRequest(
          request,
          params.id,
          params.interval,
        ),
    },
  },
})
