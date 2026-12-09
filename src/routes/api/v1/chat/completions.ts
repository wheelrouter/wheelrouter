import { createFileRoute } from '@tanstack/react-router'

import { handleChatCompletionsApiPost } from '#/lib/ai/chat-completions-api.server'

export const Route = createFileRoute('/api/v1/chat/completions')({
  server: {
    handlers: {
      POST: ({ request }) => handleChatCompletionsApiPost(request),
    },
  },
})
