import { createFileRoute } from '@tanstack/react-router'

import {
  handleWorkspaceInviteDecisionRequest,
  readWorkspaceInviteDecisionBody,
} from '#/lib/workspace-invitations-api.server'

export const Route = createFileRoute('/api/workspace-invitations/$token')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const decision = await readWorkspaceInviteDecisionBody(request)
        if (decision instanceof Response) return decision
        return handleWorkspaceInviteDecisionRequest(params.token, decision)
      },
    },
  },
})
