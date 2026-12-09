import { createFileRoute } from '@tanstack/react-router'

import {
  handleOpenRouterByokCreateRequest,
  handleOpenRouterByokListRequest,
} from '#/lib/byok-api.server'

export const Route = createFileRoute('/byok')({
  server: {
    handlers: {
      GET: ({ request }) => handleOpenRouterByokListRequest(request),
      POST: ({ request }) => handleOpenRouterByokCreateRequest(request),
    },
  },
})
