import { createFileRoute } from '@tanstack/react-router'

import { handleOpenRouterGuardrailKeysRemoveRequest } from '#/lib/guardrails-api.server'

export const Route = createFileRoute('/guardrails/$id/assignments/keys/remove')({
  server: {
    handlers: {
      POST: ({ request, params }) =>
        handleOpenRouterGuardrailKeysRemoveRequest(request, params.id),
    },
  },
})
