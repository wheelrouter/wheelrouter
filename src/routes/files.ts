import { createFileRoute } from '@tanstack/react-router'

import {
  handleFilesListRequest,
  handleFilesUploadRequest,
} from '#/lib/files-api.server'

export const Route = createFileRoute('/files')({
  server: {
    handlers: {
      GET: ({ request }) => handleFilesListRequest(request),
      POST: ({ request }) => handleFilesUploadRequest(request),
    },
  },
})
