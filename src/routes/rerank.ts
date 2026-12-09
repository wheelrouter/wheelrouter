import { createFileRoute } from '@tanstack/react-router'

import { handleRerankApiPost } from '#/lib/ai/rerank-api.server'

export const Route = createFileRoute('/rerank')({
  server: {
    handlers: {
      POST: ({ request }) => handleRerankApiPost(request),
    },
  },
})
