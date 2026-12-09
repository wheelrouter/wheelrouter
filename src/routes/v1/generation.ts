import { createFileRoute } from '@tanstack/react-router'

import { handleGenerationMetadataRequest } from '#/lib/ai/generation-metadata.server'

export const Route = createFileRoute('/v1/generation')({
  server: {
    handlers: {
      GET: ({ request }) => handleGenerationMetadataRequest(request),
    },
  },
})
