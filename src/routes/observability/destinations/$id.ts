import { createFileRoute } from '@tanstack/react-router'

import {
  handleOpenRouterObservabilityDestinationDeleteRequest,
  handleOpenRouterObservabilityDestinationGetRequest,
  handleOpenRouterObservabilityDestinationUpdateRequest,
} from '#/lib/observability-destinations-api.server'

export const Route = createFileRoute('/observability/destinations/$id')({
  server: {
    handlers: {
      DELETE: ({ request, params }) =>
        handleOpenRouterObservabilityDestinationDeleteRequest(request, params.id),
      GET: ({ request, params }) =>
        handleOpenRouterObservabilityDestinationGetRequest(request, params.id),
      PATCH: ({ request, params }) =>
        handleOpenRouterObservabilityDestinationUpdateRequest(request, params.id),
    },
  },
})
