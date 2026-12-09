import { createFileRoute } from '@tanstack/react-router'

import { handleModelListRequest } from '#/lib/ai/model-list.server'

export const Route = createFileRoute('/v1/models')({
  server: {
    handlers: {
      GET: ({ request }) => handleModelListRequest(request),
    },
  },
})
