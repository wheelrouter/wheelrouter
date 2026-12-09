import { createFileRoute } from '@tanstack/react-router'

import { handleEmbeddingsApiPost } from '#/lib/ai/embeddings-api.server'

export const Route = createFileRoute('/api/v1/embeddings')({
  server: {
    handlers: {
      POST: ({ request }) => handleEmbeddingsApiPost(request),
    },
  },
})
