import { createFileRoute } from '@tanstack/react-router'

import { handleActivitySummaryRequest } from '#/lib/activity-api.server'

export const Route = createFileRoute('/v1/activity')({
  server: {
    handlers: {
      GET: ({ request }) => handleActivitySummaryRequest(request),
    },
  },
})
