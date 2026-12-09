import { createFileRoute } from '@tanstack/react-router'

import { handleCreditsSummaryRequest } from '#/lib/credits-api.server'

export const Route = createFileRoute('/api/v1/credits')({
  server: {
    handlers: {
      GET: handleGet,
    },
  },
})

async function handleGet({ request }: { request: Request }) {
  return handleCreditsSummaryRequest(request)
}
