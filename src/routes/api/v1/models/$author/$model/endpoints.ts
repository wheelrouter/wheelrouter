import { createFileRoute } from '@tanstack/react-router'

import { handleModelEndpointsRequest } from '#/lib/ai/model-endpoints.server'

export const Route = createFileRoute('/api/v1/models/$author/$model/endpoints')({
  server: {
    handlers: {
      GET: handleGet,
    },
  },
})

function handleGet({
  params,
  request,
}: {
  params: { author: string; model: string }
  request: Request
}) {
  return handleModelEndpointsRequest({
    author: params.author,
    modelSlug: params.model,
    request,
  })
}
