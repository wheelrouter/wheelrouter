import { createFileRoute } from '@tanstack/react-router'

import { createLlmsTxt } from '#/lib/llms-docs.server'

export const Route = createFileRoute('/llms.txt')({
  server: {
    handlers: {
      GET: ({ request }) => {
        const origin = new URL(request.url).origin

        return new Response(createLlmsTxt(origin), {
          headers: {
            'cache-control': 'public, max-age=300',
            'content-type': 'text/plain; charset=utf-8',
          },
        })
      },
    },
  },
})
