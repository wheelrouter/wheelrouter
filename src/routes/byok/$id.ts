import { createFileRoute } from '@tanstack/react-router'

import {
  handleOpenRouterByokDeleteRequest,
  handleOpenRouterByokGetRequest,
  handleOpenRouterByokUpdateRequest,
} from '#/lib/byok-api.server'

export const Route = createFileRoute('/byok/$id')({
  server: {
    handlers: {
      DELETE: ({ request, params }) =>
        handleOpenRouterByokDeleteRequest(request, params.id),
      GET: ({ request, params }) =>
        handleOpenRouterByokGetRequest(request, params.id),
      PATCH: ({ request, params }) =>
        handleOpenRouterByokUpdateRequest(request, params.id),
    },
  },
})
