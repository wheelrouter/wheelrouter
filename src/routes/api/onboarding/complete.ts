import { createFileRoute } from '@tanstack/react-router'

import {
  API_ERROR_CODES,
  apiErrorResponse,
  unauthorizedResponse,
} from '#/lib/http-json'

// POST /api/onboarding/complete -> marks the wizard complete (sets completedAt).
// Idempotent: repeated calls keep the original completion timestamp.
export const Route = createFileRoute('/api/onboarding/complete')({
  server: {
    handlers: {
      POST: async () => {
        try {
          const { completeOnboarding } = await import('#/lib/onboarding.server')
          return Response.json(await completeOnboarding())
        } catch (error) {
          if (error instanceof Response) {
            return error.status === 401 ? unauthorizedResponse() : error
          }
          console.error('Could not complete onboarding', error)
          return apiErrorResponse(
            API_ERROR_CODES.apiKeyOperationFailed,
            'Could not complete onboarding. Retry.',
            503,
          )
        }
      },
    },
  },
})
