import { createFileRoute } from '@tanstack/react-router'

import { handleOpenRouterGuardrailMemberAssignmentsListRequest } from '#/lib/guardrails-api.server'

export const Route = createFileRoute('/guardrails/assignments/members')({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleOpenRouterGuardrailMemberAssignmentsListRequest(request),
    },
  },
})
