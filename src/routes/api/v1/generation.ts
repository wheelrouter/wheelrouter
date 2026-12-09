import { createFileRoute } from '@tanstack/react-router'

import { handleGenerationMetadataRequest } from '#/lib/ai/generation-metadata.server'

export const Route = createFileRoute('/api/v1/generation')({
  server: {
    handlers: {
      GET: handleGet,
    },
  },
})

async function handleGet({ request }: { request: Request }) {
  return handleGenerationMetadataRequest(request)
}
