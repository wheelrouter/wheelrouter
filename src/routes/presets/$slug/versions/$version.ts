import { createFileRoute } from '@tanstack/react-router'

import { handleGetPresetVersionRequest } from '#/lib/presets-api.server'

export const Route = createFileRoute('/presets/$slug/versions/$version')({
  server: {
    handlers: {
      GET: ({ params, request }) =>
        handleGetPresetVersionRequest(request, params.slug, params.version),
    },
  },
})
