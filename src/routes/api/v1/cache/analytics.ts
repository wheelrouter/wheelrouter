import { createFileRoute } from '@tanstack/react-router'

import { handleResponseCacheAnalyticsRequest } from '#/lib/response-cache.server'

export const Route = createFileRoute('/api/v1/cache/analytics')({
  server: {
    handlers: {
      GET: ({ request }) => handleResponseCacheAnalyticsRequest(request),
    },
  },
})
