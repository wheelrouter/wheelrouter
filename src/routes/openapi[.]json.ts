import { createFileRoute } from '@tanstack/react-router'

import { createOpenApiDocument } from '#/lib/openapi-contract.server'

export const Route = createFileRoute('/openapi.json')({
  server: {
    handlers: {
      GET: ({ request }) => {
        const origin = new URL(request.url).origin

        return Response.json(createOpenApiDocument(origin), {
          headers: {
            'cache-control': 'public, max-age=300',
          },
        })
      },
    },
  },
})
