import { createFileRoute } from '@tanstack/react-router'

import { handleAudioTranscriptionsApiPost } from '#/lib/ai/audio-api.server'

export const Route = createFileRoute('/audio/transcriptions')({
  server: {
    handlers: {
      POST: ({ request }) => handleAudioTranscriptionsApiPost(request),
    },
  },
})
