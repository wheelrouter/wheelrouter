import { createFileRoute } from '@tanstack/react-router'

import { handleOpenRouterObservabilityDestinationAuditEventsListRequest } from '#/lib/observability-destinations-api.server'

export const Route = createFileRoute(
  '/observability/destination-audit-events',
)({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleOpenRouterObservabilityDestinationAuditEventsListRequest(request),
    },
  },
})
