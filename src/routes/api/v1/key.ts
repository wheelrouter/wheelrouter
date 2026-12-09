import { createFileRoute } from '@tanstack/react-router'

import { handleKeyIntrospectionRequest } from '#/lib/key-introspection-api.server'

export const Route = createFileRoute('/api/v1/key')({
  server: {
    handlers: {
      GET: handleGet,
    },
  },
})

async function handleGet({ request }: { request: Request }) {
  return handleKeyIntrospectionRequest(request)
}
