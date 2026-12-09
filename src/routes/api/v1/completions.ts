import { createFileRoute } from '@tanstack/react-router'

import { handleTextCompletionRequest } from '#/lib/ai/text-completions.server'

export const Route = createFileRoute('/api/v1/completions')({
  server: {
    handlers: {
      POST: ({ request }) => handleTextCompletionRequest(request),
    },
  },
})
