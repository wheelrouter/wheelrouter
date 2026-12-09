import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/health')({
  server: {
    handlers: {
      GET: async () => {
        const { handleLivenessRequest } = await import(
          '#/lib/deployment-health.server'
        )

        return handleLivenessRequest()
      },
    },
  },
})
