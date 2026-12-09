import { createFileRoute } from '@tanstack/react-router'

import { handleOpenRouterGuardrailMembersRemoveRequest } from '#/lib/guardrails-api.server'

export const Route = createFileRoute('/guardrails/$id/assignments/members/remove')({
  server: {
    handlers: {
      POST: ({ request, params }) =>
        handleOpenRouterGuardrailMembersRemoveRequest(request, params.id),
    },
  },
})
