import { createFileRoute } from '@tanstack/react-router'

import { handleGetPresetRequest } from '#/lib/presets-api.server'

export const Route = createFileRoute('/presets/$slug')({
  server: {
    handlers: {
      GET: ({ params, request }) =>
        handleGetPresetRequest(request, params.slug),
    },
  },
})
