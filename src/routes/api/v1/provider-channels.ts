import { createFileRoute } from '@tanstack/react-router'

import {
  handleProviderChannelCreateRequest,
  handleProviderChannelListRequest,
} from '#/lib/provider-channels-api.server'

export const Route = createFileRoute('/api/v1/provider-channels')({
  server: {
    handlers: {
      GET: ({ request }) => handleProviderChannelListRequest(request),
      POST: ({ request }) => handleProviderChannelCreateRequest(request),
    },
  },
})
