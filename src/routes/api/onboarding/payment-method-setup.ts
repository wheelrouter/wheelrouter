import { createFileRoute } from '@tanstack/react-router'

import {
  API_ERROR_CODES,
  apiErrorResponse,
  unauthorizedResponse,
} from '#/lib/http-json'

// POST /api/onboarding/payment-method-setup -> creates a Stripe setup-session
// with wizard-specific redirect URLs. Card data only ever touches Stripe.
// Returns one of:
//   { url }           -> redirect the browser to Stripe Checkout
//   { skipped: true } -> Stripe not configured; client auto-advances to step 4
//   { error }         -> recoverable failure message
export const Route = createFileRoute('/api/onboarding/payment-method-setup')({
  server: {
    handlers: {
      POST: async () => {
        try {
          const { createPaymentMethodSetupSessionForWizard } = await import(
            '#/lib/onboarding.server'
          )
          return Response.json(await createPaymentMethodSetupSessionForWizard())
        } catch (error) {
          if (error instanceof Response) {
            return error.status === 401 ? unauthorizedResponse() : error
          }
          console.error('Could not start onboarding payment setup', error)
          return apiErrorResponse(
            API_ERROR_CODES.apiKeyOperationFailed,
            'Could not start payment setup. Retry.',
            503,
          )
        }
      },
    },
  },
})
