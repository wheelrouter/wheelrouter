import { createFileRoute } from '@tanstack/react-router'

import { handleListPresetsRequest } from '#/lib/presets-api.server'

export const Route = createFileRoute('/presets')({
  server: {
    handlers: {
      GET: ({ request }) => handleListPresetsRequest(request),
    },
  },
})
