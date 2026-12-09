import { createFileRoute } from '@tanstack/react-router'

import {
  handleOpenRouterGuardrailDeleteRequest,
  handleOpenRouterGuardrailGetRequest,
  handleOpenRouterGuardrailUpdateRequest,
} from '#/lib/guardrails-api.server'

export const Route = createFileRoute('/guardrails/$id')({
  server: {
    handlers: {
      DELETE: ({ request, params }) =>
        handleOpenRouterGuardrailDeleteRequest(request, params.id),
      GET: ({ request, params }) =>
        handleOpenRouterGuardrailGetRequest(request, params.id),
      PATCH: ({ request, params }) =>
        handleOpenRouterGuardrailUpdateRequest(request, params.id),
    },
  },
})
