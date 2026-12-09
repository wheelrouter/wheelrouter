import { createFileRoute } from '@tanstack/react-router'

import { handleOpenRouterPresetMessagesCreateRequest } from '#/lib/presets-api.server'

export const Route = createFileRoute('/presets/$slug/messages')({
  server: {
    handlers: {
      POST: ({ request, params }) =>
        handleOpenRouterPresetMessagesCreateRequest(request, params.slug),
    },
  },
})
