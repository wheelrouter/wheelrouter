import { createFileRoute } from '@tanstack/react-router'

import { handleProviderChannelDashboardListRequest } from '#/lib/provider-channel-dashboard-api.server'

export const Route = createFileRoute('/api/provider-channels')({
  server: {
    handlers: {
      GET: ({ request }) => handleProviderChannelDashboardListRequest(request),
    },
  },
})
