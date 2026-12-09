import { createFileRoute } from '@tanstack/react-router'

import {
  handleApiKeyItemDelete,
  handleApiKeyItemGet,
  handleApiKeyItemPatch,
} from '#/lib/api-key-management-api.server'

export const Route = createFileRoute('/api/v1/keys/$keyId')({
  server: {
    handlers: {
      DELETE: ({ params, request }) =>
        handleApiKeyItemDelete({ keyId: params.keyId, request }),
      GET: ({ params, request }) =>
        handleApiKeyItemGet({ keyId: params.keyId, request }),
      PATCH: ({ params, request }) =>
        handleApiKeyItemPatch({ keyId: params.keyId, request }),
    },
  },
})
