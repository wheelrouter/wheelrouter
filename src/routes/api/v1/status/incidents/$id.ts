import { createFileRoute } from '@tanstack/react-router'

import {
  handleProviderIncidentDeleteRequest,
  handleProviderIncidentGetRequest,
  handleProviderIncidentUpdateRequest,
} from '#/lib/provider-incidents-api.server'

export const Route = createFileRoute('/api/v1/status/incidents/$id')({
  server: {
    handlers: {
      DELETE: ({ params, request }) =>
        handleProviderIncidentDeleteRequest(request, params.id),
      GET: ({ params, request }) =>
        handleProviderIncidentGetRequest(request, params.id),
      PATCH: ({ params, request }) =>
        handleProviderIncidentUpdateRequest(request, params.id),
    },
  },
})
