import { createFileRoute } from '@tanstack/react-router'

import { handleResponsesApiPost } from '#/lib/ai/responses-api.server'

export const Route = createFileRoute('/responses')({
  server: {
    handlers: {
      POST: ({ request }) => handleResponsesApiPost(request),
    },
  },
})
