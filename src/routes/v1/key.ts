import { createFileRoute } from '@tanstack/react-router'

import { handleKeyIntrospectionRequest } from '#/lib/key-introspection-api.server'

export const Route = createFileRoute('/v1/key')({
  server: {
    handlers: {
      GET: ({ request }) => handleKeyIntrospectionRequest(request),
    },
  },
})
