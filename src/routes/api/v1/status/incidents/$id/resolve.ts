import { createFileRoute } from '@tanstack/react-router'

import { handleProviderIncidentResolveRequest } from '#/lib/provider-incidents-api.server'

export const Route = createFileRoute('/api/v1/status/incidents/$id/resolve')({
  server: {
    handlers: {
      POST: ({ params, request }) =>
        handleProviderIncidentResolveRequest(request, params.id),
    },
  },
})
