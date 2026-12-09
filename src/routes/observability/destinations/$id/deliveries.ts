import { createFileRoute } from '@tanstack/react-router'

import { handleOpenRouterObservabilityDeliveryHistoryListRequest } from '#/lib/observability-destinations-api.server'

export const Route = createFileRoute(
  '/observability/destinations/$id/deliveries',
)({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        handleOpenRouterObservabilityDeliveryHistoryListRequest(
          request,
          params.id,
        ),
    },
  },
})
