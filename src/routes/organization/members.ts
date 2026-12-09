import { createFileRoute } from '@tanstack/react-router'

import { handleOpenRouterOrganizationMembersListRequest } from '#/lib/organization-members-api.server'

export const Route = createFileRoute('/organization/members')({
  server: {
    handlers: {
      GET: ({ request }) => handleOpenRouterOrganizationMembersListRequest(request),
    },
  },
})
