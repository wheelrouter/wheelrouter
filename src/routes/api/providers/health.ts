import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/providers/health')({
  server: {
    handlers: {
      GET: async () => {
        const { listProviderHealthForCurrentUser } = await import(
          '#/lib/usage.server'
        )

        return Response.json({
          data: await listProviderHealthForCurrentUser(),
        })
      },
    },
  },
})
