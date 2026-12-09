import { createFileRoute } from '@tanstack/react-router'

import { handleGenerationMetadataRequest } from '#/lib/ai/generation-metadata.server'

export const Route = createFileRoute('/generation')({
  server: {
    handlers: {
      GET: ({ request }) => handleGenerationMetadataRequest(request),
    },
  },
})
