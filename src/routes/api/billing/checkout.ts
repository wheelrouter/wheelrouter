import { createFileRoute } from '@tanstack/react-router'

import { parseRequestedCreditTopUpAmountUsd } from '#/lib/billing-config'
import {
  API_ERROR_CODES,
  readJsonObjectBody,
} from '#/lib/http-json'

export const Route = createFileRoute('/api/billing/checkout')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { createCheckoutSessionForCurrentUser } = await import(
          '#/lib/billing.server'
        )
        const parsed = await readJsonObjectBody<{ amountUsd?: unknown }>(request)

        if (!parsed.ok) {
          return parsed.response
        }

        const result = await createCheckoutSessionForCurrentUser(
          parseRequestedCreditTopUpAmountUsd(parsed.body.amountUsd),
        )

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
