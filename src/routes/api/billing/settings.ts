import { createFileRoute } from '@tanstack/react-router'

import { readJsonObjectBody } from '#/lib/http-json'

export const Route = createFileRoute('/api/billing/settings')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { getCreditWalletControlsForRequest } = await import(
          '#/lib/credits.server'
        )
        const result = await getCreditWalletControlsForRequest(request)

        if (result instanceof Response) {
          return result
        }

        return Response.json(result)
      },
      PATCH: async ({ request }) => {
        const { updateCreditWalletControlsForRequest } = await import(
          '#/lib/credits.server'
        )
        const parsed = await readJsonObjectBody<{
          autoTopUpAmountUsd?: unknown
          autoTopUpEnabled?: unknown
          lowBalanceAlertUsd?: unknown
        }>(request)

        if (!parsed.ok) {
          return parsed.response
        }

        const result = await updateCreditWalletControlsForRequest(
          request,
          parsed.body,
        )

        if (result instanceof Response) {
          return result
        }

        return Response.json(result)
      },
    },
  },
})
