import { createFileRoute } from '@tanstack/react-router'

import { handleZdrEndpointsRequest } from '#/lib/ai/zdr-endpoints.server'

export const Route = createFileRoute('/endpoints/zdr')({
  server: {
    handlers: {
      GET: ({ request }) => handleZdrEndpointsRequest(request),
    },
  },
})
