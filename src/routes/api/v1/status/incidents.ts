import { createFileRoute } from '@tanstack/react-router'

import {
  handleProviderIncidentCreateRequest,
  handleProviderIncidentsListRequest,
} from '#/lib/provider-incidents-api.server'

export const Route = createFileRoute('/api/v1/status/incidents')({
  server: {
    handlers: {
      GET: ({ request }) => handleProviderIncidentsListRequest(request),
      POST: ({ request }) => handleProviderIncidentCreateRequest(request),
    },
  },
})
