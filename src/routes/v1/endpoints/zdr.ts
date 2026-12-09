import { createFileRoute } from '@tanstack/react-router'

import { handleZdrEndpointsRequest } from '#/lib/ai/zdr-endpoints.server'

export const Route = createFileRoute('/v1/endpoints/zdr')({
  server: {
    handlers: {
      GET: ({ request }) => handleZdrEndpointsRequest(request),
    },
  },
})
