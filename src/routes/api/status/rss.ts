import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/status/rss')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handlePublicStatusRssRequest } = await import(
          '#/lib/public-status-api.server'
        )
        return handlePublicStatusRssRequest(request)
      },
    },
  },
})
