import { createFileRoute } from '@tanstack/react-router'

import { handleGenerationContentRequest } from '#/lib/ai/generation-content-api.server'

export const Route = createFileRoute('/generation/content')({
  server: {
    handlers: {
      GET: ({ request }) => handleGenerationContentRequest(request),
    },
  },
})
