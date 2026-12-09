import { createFileRoute } from '@tanstack/react-router'

import { handleImageGenerationApiPost } from '#/lib/ai/image-api.server'

export const Route = createFileRoute('/images')({
  server: {
    handlers: {
      POST: ({ request }) => handleImageGenerationApiPost(request),
    },
  },
})
