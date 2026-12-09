import { createFileRoute } from '@tanstack/react-router'

import { handleAnalyticsMetaRequest } from '#/lib/analytics-api.server'

export const Route = createFileRoute('/analytics/meta')({
  server: {
    handlers: {
      GET: ({ request }) => handleAnalyticsMetaRequest(request),
    },
  },
})
