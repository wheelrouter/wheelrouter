import { createFileRoute } from '@tanstack/react-router'

import { handleActivitySummaryRequest } from '#/lib/activity-api.server'

export const Route = createFileRoute('/api/v1/activity')({
  server: {
    handlers: {
      GET: handleGet,
    },
  },
})

async function handleGet({ request }: { request: Request }) {
  return handleActivitySummaryRequest(request)
}
