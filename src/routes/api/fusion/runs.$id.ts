import { createFileRoute } from '@tanstack/react-router'

import {
  handleFusionRunDeleteRequest,
  handleFusionRunGetRequest,
} from '#/lib/fusion/fusion-runs-api.server'

export const Route = createFileRoute('/api/fusion/runs/$id')({
  server: {
    handlers: {
      DELETE: ({ params, request }) =>
        handleFusionRunDeleteRequest(request, params.id),
      GET: ({ params, request }) => handleFusionRunGetRequest(request, params.id),
    },
  },
})
