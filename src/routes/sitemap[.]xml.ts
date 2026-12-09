import { createFileRoute } from '@tanstack/react-router'

import { createPublicSitemapXml } from '#/lib/public-discovery.server'

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: ({ request }) => {
        const origin = new URL(request.url).origin

        return new Response(createPublicSitemapXml(origin), {
          headers: {
            'cache-control': 'public, max-age=300',
            'content-type': 'application/xml; charset=utf-8',
          },
        })
      },
    },
  },
})
