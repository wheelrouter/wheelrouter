import { createFileRoute } from '@tanstack/react-router'

import { handleModelCountRequest } from '#/lib/ai/model-count.server'

export const Route = createFileRoute('/api/v1/models/count')({
  server: {
    handlers: {
      GET: ({ request }) => handleModelCountRequest(request),
    },
  },
})
