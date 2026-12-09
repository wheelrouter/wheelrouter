import { createFileRoute } from '@tanstack/react-router'

import { handleOpenRouterPresetResponsesCreateRequest } from '#/lib/presets-api.server'

export const Route = createFileRoute('/presets/$slug/responses')({
  server: {
    handlers: {
      POST: ({ request, params }) =>
        handleOpenRouterPresetResponsesCreateRequest(request, params.slug),
    },
  },
})
