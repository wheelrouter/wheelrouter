import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/billing/status')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { getBillingStatusForRequest } = await import(
          '#/lib/billing.server'
        )
        const result = await getBillingStatusForRequest(request)

        if (result instanceof Response) {
          return result
        }

        return Response.json(result)
      },
    },
  },
})
