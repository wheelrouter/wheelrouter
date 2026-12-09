import { createFileRoute } from '@tanstack/react-router'

import { handleProviderChannelRecoveryRequest } from '#/lib/provider-channel-recovery-api.server'

export const Route = createFileRoute('/api/internal/provider-channel-recovery')({
  server: {
    handlers: {
      POST: ({ request }) => handleProviderChannelRecoveryRequest(request),
    },
  },
})
