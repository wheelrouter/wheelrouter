import { createFileRoute } from '@tanstack/react-router'

import { handleImageModelsListRequest } from '#/lib/ai/image-api.server'

export const Route = createFileRoute('/images/models')({
  server: {
    handlers: {
      GET: () => handleImageModelsListRequest(),
    },
  },
})
