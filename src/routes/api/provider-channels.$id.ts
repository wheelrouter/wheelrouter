import { createFileRoute } from '@tanstack/react-router'

import { handleProviderChannelDashboardUpdateRequest } from '#/lib/provider-channel-dashboard-api.server'

export const Route = createFileRoute('/api/provider-channels/$id')({
  server: {
    handlers: {
      PATCH: ({ params, request }) =>
        handleProviderChannelDashboardUpdateRequest(request, params.id),
    },
  },
})
