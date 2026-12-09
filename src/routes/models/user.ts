import { createFileRoute } from '@tanstack/react-router'

import { handleUserModelListRequest } from '#/lib/ai/model-list.server'

export const Route = createFileRoute('/models/user')({
  server: {
    handlers: {
      GET: ({ request }) => handleUserModelListRequest(request),
    },
  },
})
