import { createFileRoute } from '@tanstack/react-router'

import { handleFileContentRequest } from '#/lib/files-api.server'

export const Route = createFileRoute('/files/$fileId/content')({
  server: {
    handlers: {
      GET: ({ params, request }) => handleFileContentRequest(request, params.fileId),
    },
  },
})
