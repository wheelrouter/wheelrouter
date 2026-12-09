import { createFileRoute } from '@tanstack/react-router'

import {
  handleFusionRunCreateRequest,
  handleFusionRunListRequest,
} from '#/lib/fusion/fusion-runs-api.server'

export const Route = createFileRoute('/api/fusion/runs')({
  server: {
    handlers: {
      GET: ({ request }) => handleFusionRunListRequest(request),
      POST: ({ request }) => handleFusionRunCreateRequest(request),
    },
  },
})
