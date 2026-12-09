import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/generation/feedback')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const { handleSessionGenerationFeedbackRequest } = await import(
            '#/lib/ai/generation-feedback-session-api.server'
          )
          return handleSessionGenerationFeedbackRequest(request)
        } catch {
          return Response.json(
            { code: 'internal_error', error: 'Internal server error' },
            { status: 500 },
          )
        }
      },
    },
  },
})
