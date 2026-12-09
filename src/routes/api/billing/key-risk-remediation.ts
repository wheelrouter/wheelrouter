import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/billing/key-risk-remediation')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { getBillingKeyRiskRemediationPlanForRequest } =
          await import('#/lib/credits.server')
        const result = await getBillingKeyRiskRemediationPlanForRequest(request)

        if (result instanceof Response) {
          return result
        }

        return Response.json(result)
      },
      POST: async ({ request }) => {
        const { applyBillingKeyRiskRemediationForRequest } =
          await import('#/lib/credits.server')
        const result = await applyBillingKeyRiskRemediationForRequest(request)

        if (result instanceof Response) {
          return result
        }

        return Response.json(result)
      },
    },
  },
})
