import { createFileRoute } from '@tanstack/react-router'

import { handleCreditsSummaryRequest } from '#/lib/credits-api.server'

export const Route = createFileRoute('/v1/credits')({
  server: {
    handlers: {
      GET: ({ request }) => handleCreditsSummaryRequest(request),
    },
  },
})
