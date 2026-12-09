import { createFileRoute } from '@tanstack/react-router'

import { handleChatCompletionsApiPost } from '#/lib/ai/chat-completions-api.server'

export const Route = createFileRoute('/v1/chat/completions')({
  server: {
    handlers: {
      POST: handlePost,
    },
  },
})

async function handlePost({ request }: { request: Request }) {
  return handleChatCompletionsApiPost(request)
}
