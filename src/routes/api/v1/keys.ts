import { createFileRoute } from '@tanstack/react-router'

import {
  handleApiKeysCollectionDelete,
  handleApiKeysCollectionGet,
  handleApiKeysCollectionPatch,
  handleApiKeysCollectionPost,
} from '#/lib/api-key-management-api.server'

export const Route = createFileRoute('/api/v1/keys')({
  server: {
    handlers: {
      DELETE: ({ request }) => handleApiKeysCollectionDelete(request),
      GET: ({ request }) => handleApiKeysCollectionGet(request),
      PATCH: ({ request }) => handleApiKeysCollectionPatch(request),
      POST: ({ request }) => handleApiKeysCollectionPost(request),
    },
  },
})
