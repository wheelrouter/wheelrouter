import { createFileRoute } from '@tanstack/react-router'

import { handleModelDetailRequest } from '#/lib/ai/model-detail.server'

export const Route = createFileRoute('/model/$author/$slug')({
  server: {
    handlers: {
      GET: ({ params, request }) =>
        handleModelDetailRequest({
          author: params.author,
          slug: params.slug,
          request,
        }),
    },
  },
})
