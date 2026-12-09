import { createFileRoute } from '@tanstack/react-router'

import { handleListPresetVersionsRequest } from '#/lib/presets-api.server'

export const Route = createFileRoute('/presets/$slug/versions')({
  server: {
    handlers: {
      GET: ({ params, request }) =>
        handleListPresetVersionsRequest(request, params.slug),
    },
  },
})
