import { createFileRoute } from '@tanstack/react-router'

import {
  API_ERROR_CODES,
  apiErrorResponse,
  readJsonObjectBody,
  unauthorizedResponse,
} from '#/lib/http-json'

// Session-gated wizard state.
//
// GET  -> current OnboardingState + readiness snapshot. NEVER contains the
//         plaintext API key (security R1) — plaintext is isolated to
//         POST /api/onboarding/key-reveal.
// POST -> records step progress; body { step: 1..5, accountType? }.
export const Route = createFileRoute('/api/onboarding/state')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { getOnboardingState } = await import('#/lib/onboarding.server')
          return Response.json(await getOnboardingState())
        } catch (error) {
          if (error instanceof Response) {
            return error.status === 401 ? unauthorizedResponse() : error
          }
          console.error('Could not read onboarding state', error)
          return apiErrorResponse(
            API_ERROR_CODES.apiKeyOperationFailed,
            'Could not read onboarding state. Check database connectivity and retry.',
            503,
          )
        }
      },
      POST: async ({ request }) => {
        try {
          const parsed = await readJsonObjectBody<{
            step?: unknown
            accountType?: unknown
          }>(request)

          if (!parsed.ok) {
            return parsed.response
          }

          const { recordOnboardingProgress } = await import(
            '#/lib/onboarding.server'
          )
          return Response.json(
            await recordOnboardingProgress({
              step: Number(parsed.body.step),
              accountType: parsed.body.accountType,
            }),
          )
        } catch (error) {
          if (error instanceof Response) {
            return error.status === 401 ? unauthorizedResponse() : error
          }
          console.error('Could not record onboarding progress', error)
          return apiErrorResponse(
            API_ERROR_CODES.apiKeyOperationFailed,
            'Could not record onboarding progress. Retry.',
            503,
          )
        }
      },
    },
  },
})
