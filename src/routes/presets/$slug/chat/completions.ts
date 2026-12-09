import { createFileRoute } from '@tanstack/react-router'

import { handleOpenRouterPresetChatCompletionsCreateRequest } from '#/lib/presets-api.server'

export const Route = createFileRoute('/presets/$slug/chat/completions')({
  server: {
    handlers: {
      POST: ({ request, params }) =>
        handleOpenRouterPresetChatCompletionsCreateRequest(request, params.slug),
    },
  },
})
