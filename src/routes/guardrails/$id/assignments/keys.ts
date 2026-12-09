import { createFileRoute } from '@tanstack/react-router'

import {
  handleOpenRouterGuardrailKeyAssignmentsListRequest,
  handleOpenRouterGuardrailKeysAssignRequest,
} from '#/lib/guardrails-api.server'

export const Route = createFileRoute('/guardrails/$id/assignments/keys')({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        handleOpenRouterGuardrailKeyAssignmentsListRequest(request, params.id),
      POST: ({ request, params }) =>
        handleOpenRouterGuardrailKeysAssignRequest(request, params.id),
    },
  },
})
