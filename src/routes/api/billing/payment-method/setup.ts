import { createFileRoute } from '@tanstack/react-router'

import { API_ERROR_CODES } from '#/lib/http-json'

export const Route = createFileRoute('/api/billing/payment-method/setup')({
  server: {
    handlers: {
      POST: async () => {
        const { createPaymentMethodSetupSessionForCurrentUser } = await import(
          '#/lib/billing.server'
        )
        const result = await createPaymentMethodSetupSessionForCurrentUser()

        if ('error' in result) {
          return Response.json(
            {
              code: API_ERROR_CODES.stripeNotConfigured,
              error: result.error,
              links: result.links,
            },
            { status: 501 },
          )
        }

        return Response.json(result)
      },
    },
  },
})
