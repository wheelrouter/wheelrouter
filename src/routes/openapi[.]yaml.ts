import { createFileRoute } from '@tanstack/react-router'

import { createOpenApiDocument } from '#/lib/openapi-contract.server'
import { serializeOpenApiYaml } from '#/lib/openapi-yaml.server'

export const Route = createFileRoute('/openapi.yaml')({
  server: {
    handlers: {
      GET: ({ request }) => {
        const origin = new URL(request.url).origin

        return new Response(
          serializeOpenApiYaml(createOpenApiDocument(origin)),
          {
            headers: {
              'cache-control': 'public, max-age=300',
              'content-type': 'application/yaml; charset=utf-8',
            },
          },
        )
      },
    },
  },
})
