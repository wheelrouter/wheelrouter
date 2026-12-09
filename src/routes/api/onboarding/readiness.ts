import { createFileRoute } from '@tanstack/react-router'

import {
  API_ERROR_CODES,
  apiErrorResponse,
  unauthorizedResponse,
} from '#/lib/http-json'

export const Route = createFileRoute('/api/onboarding/readiness')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const [{ getPersonalOnboardingReadinessForUser }, { readCurrentSession }] =
            await Promise.all([
              import('#/lib/personal-onboarding-readiness.server'),
              import('#/lib/session.server'),
            ])
          const session = await readCurrentSession()

          if (!session) {
            return unauthorizedResponse()
          }

          return Response.json(
            await getPersonalOnboardingReadinessForUser(session.user),
          )
        } catch (error) {
          console.error('Could not read personal onboarding readiness', error)
          return apiErrorResponse(
            API_ERROR_CODES.apiKeyOperationFailed,
            'Could not read personal onboarding readiness. Check database connectivity and retry.',
            503,
          )
        }
      },
    },
  },
})
