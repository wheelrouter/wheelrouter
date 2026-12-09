import { createFileRoute } from '@tanstack/react-router'

import {
  handleOpenRouterGuardrailMemberAssignmentsListRequest,
  handleOpenRouterGuardrailMembersAssignRequest,
} from '#/lib/guardrails-api.server'

export const Route = createFileRoute('/guardrails/$id/assignments/members')({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        handleOpenRouterGuardrailMemberAssignmentsListRequest(request, params.id),
      POST: ({ request, params }) =>
        handleOpenRouterGuardrailMembersAssignRequest(request, params.id),
    },
  },
})
