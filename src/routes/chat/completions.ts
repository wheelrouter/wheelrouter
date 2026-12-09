import { createFileRoute } from '@tanstack/react-router'

import { handleChatCompletionsApiPost } from '#/lib/ai/chat-completions-api.server'

export const Route = createFileRoute('/chat/completions')({
  server: {
    handlers: {
      POST: ({ request }) => handleChatCompletionsApiPost(request),
    },
  },
})
