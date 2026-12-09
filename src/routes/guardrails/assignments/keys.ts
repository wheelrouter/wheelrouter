import { createFileRoute } from '@tanstack/react-router'

import { handleOpenRouterGuardrailKeyAssignmentsListRequest } from '#/lib/guardrails-api.server'

export const Route = createFileRoute('/guardrails/assignments/keys')({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleOpenRouterGuardrailKeyAssignmentsListRequest(request),
    },
  },
})
