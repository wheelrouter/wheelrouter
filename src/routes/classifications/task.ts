import { createFileRoute } from '@tanstack/react-router'

import { handleTaskClassificationsRequest } from '#/lib/classifications-api.server'

export const Route = createFileRoute('/classifications/task')({
  server: {
    handlers: {
      GET: ({ request }) => handleTaskClassificationsRequest(request),
    },
  },
})
