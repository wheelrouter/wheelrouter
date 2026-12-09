import { createFileRoute } from '@tanstack/react-router'

import {
  API_ERROR_CODES,
  apiErrorResponse,
  readJsonObjectBody,
} from '#/lib/http-json'

export const Route = createFileRoute('/api/chat/support-evidence')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = await readJsonObjectBody(request)

        if (!parsed.ok) {
          return parsed.response
        }

        try {
          const { recordChatSupportEvidenceForRequest } = await import(
            '#/lib/chat-support-evidence.server'
          )
          const receipt = await recordChatSupportEvidenceForRequest(
            request,
            parsed.body,
          )

          if (receipt instanceof Response) {
            return receipt
          }

          return Response.json(receipt)
        } catch (error) {
          console.error('Could not record Chat support evidence', error)
          return apiErrorResponse(
            API_ERROR_CODES.apiKeyOperationFailed,
            'Could not record Chat support evidence. Retry after support logging is available.',
            503,
          )
        }
      },
    },
  },
})
