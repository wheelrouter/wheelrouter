import { createFileRoute } from '@tanstack/react-router'

import {
  handleFileDeleteRequest,
  handleFileMetadataRequest,
} from '#/lib/files-api.server'

export const Route = createFileRoute('/files/$fileId')({
  server: {
    handlers: {
      DELETE: ({ params, request }) => handleFileDeleteRequest(request, params.fileId),
      GET: ({ params, request }) => handleFileMetadataRequest(request, params.fileId),
    },
  },
})
