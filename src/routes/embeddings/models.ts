import { createFileRoute } from '@tanstack/react-router'

import { handleEmbeddingModelsRequest } from '#/lib/openrouter-compat-api.server'

export const Route = createFileRoute('/embeddings/models')({
  server: {
    handlers: {
      GET: ({ request }) => handleEmbeddingModelsRequest(request),
    },
  },
})
