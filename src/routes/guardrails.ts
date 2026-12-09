import { createFileRoute } from '@tanstack/react-router'

import {
  handleOpenRouterGuardrailCreateRequest,
  handleOpenRouterGuardrailsListRequest,
} from '#/lib/guardrails-api.server'

export const Route = createFileRoute('/guardrails')({
  server: {
    handlers: {
      GET: ({ request }) => handleOpenRouterGuardrailsListRequest(request),
      POST: ({ request }) => handleOpenRouterGuardrailCreateRequest(request),
    },
  },
})
