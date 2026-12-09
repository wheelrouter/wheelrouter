import { createFileRoute } from '@tanstack/react-router'

import { handleMessagesApiPost } from '#/lib/ai/messages-api.server'

export const Route = createFileRoute('/messages')({
  server: {
    handlers: {
      POST: ({ request }) => handleMessagesApiPost(request),
    },
  },
})
