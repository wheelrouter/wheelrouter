import { createFileRoute } from '@tanstack/react-router'

import { handleProviderChannelUpdateRequest } from '#/lib/provider-channels-api.server'

export const Route = createFileRoute('/api/v1/provider-channels/$id')({
  server: {
    handlers: {
      PATCH: ({ params, request }) =>
        handleProviderChannelUpdateRequest(request, params.id),
    },
  },
})
