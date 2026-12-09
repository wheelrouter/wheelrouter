import { createFileRoute } from '@tanstack/react-router'

import {
  handleOpenRouterObservabilityDestinationCreateRequest,
  handleOpenRouterObservabilityDestinationsListRequest,
} from '#/lib/observability-destinations-api.server'

export const Route = createFileRoute('/observability/destinations')({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleOpenRouterObservabilityDestinationsListRequest(request),
      POST: ({ request }) =>
        handleOpenRouterObservabilityDestinationCreateRequest(request),
    },
  },
})
