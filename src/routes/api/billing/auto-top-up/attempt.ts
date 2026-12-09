import { createFileRoute } from '@tanstack/react-router'

import { API_ERROR_CODES } from '#/lib/http-json'

export const Route = createFileRoute('/api/billing/auto-top-up/attempt')({
  server: {
    handlers: {
      POST: async () => {
        const { attemptAutoTopUpForCurrentUser } = await import(
          '#/lib/billing.server'
        )
        const result = await attemptAutoTopUpForCurrentUser()

        if (result.status === 'skipped' && result.reason === 'stripe_not_configured') {
          return Response.json(
            {
              code: API_ERROR_CODES.stripeNotConfigured,
              links: result.links,
              reason: result.reason,
              status: result.status,
            },
            { status: 501 },
          )
        }

        return Response.json(result)
      },
    },
  },
})
