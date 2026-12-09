import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/status')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handlePublicStatusRequest } = await import(
          '#/lib/public-status-api.server'
        )

        return handlePublicStatusRequest(request)
      },
    },
  },
})
