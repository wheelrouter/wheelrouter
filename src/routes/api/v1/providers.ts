import { createFileRoute } from '@tanstack/react-router'

import { handleProviderListRequest } from '#/lib/ai/provider-list.server'

export const Route = createFileRoute('/api/v1/providers')({
  server: {
    handlers: {
      GET: ({ request }) => handleProviderListRequest(request),
    },
  },
})
