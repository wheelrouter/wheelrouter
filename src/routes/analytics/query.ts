import { createFileRoute } from '@tanstack/react-router'

import { handleAnalyticsQueryRequest } from '#/lib/analytics-api.server'

export const Route = createFileRoute('/analytics/query')({
  server: {
    handlers: {
      POST: ({ request }) => handleAnalyticsQueryRequest(request),
    },
  },
})
