import { createFileRoute } from '@tanstack/react-router'

import { handleModelEndpointsRequest } from '#/lib/ai/model-endpoints.server'

export const Route = createFileRoute('/models/$author/$model/endpoints')({
  server: {
    handlers: {
      GET: ({ params, request }) =>
        handleModelEndpointsRequest({
          author: params.author,
          modelSlug: params.model,
          request,
        }),
    },
  },
})
