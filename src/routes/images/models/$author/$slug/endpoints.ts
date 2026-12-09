import { createFileRoute } from '@tanstack/react-router'

import { handleImageModelEndpointsRequest } from '#/lib/ai/image-api.server'

export const Route = createFileRoute('/images/models/$author/$slug/endpoints')({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        handleImageModelEndpointsRequest(request, params.author, params.slug),
    },
  },
})
