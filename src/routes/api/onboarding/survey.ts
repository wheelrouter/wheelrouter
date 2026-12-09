import { createFileRoute } from '@tanstack/react-router'

import {
  API_ERROR_CODES,
  apiErrorResponse,
  readJsonObjectBody,
  unauthorizedResponse,
} from '#/lib/http-json'

// POST /api/onboarding/survey -> records the optional step-4 survey answer.
// Body: { source: SurveySource | null }. Survey is always optional/skippable.
export const Route = createFileRoute('/api/onboarding/survey')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const parsed = await readJsonObjectBody<{ source?: unknown }>(request)

          if (!parsed.ok) {
            return parsed.response
          }

          const { recordOnboardingSurvey } = await import(
            '#/lib/onboarding.server'
          )
          return Response.json(
            await recordOnboardingSurvey({ source: parsed.body.source }),
          )
        } catch (error) {
          if (error instanceof Response) {
            return error.status === 401 ? unauthorizedResponse() : error
          }
          console.error('Could not record onboarding survey', error)
          return apiErrorResponse(
            API_ERROR_CODES.apiKeyOperationFailed,
            'Could not record onboarding survey. Retry.',
            503,
          )
        }
      },
    },
  },
})
