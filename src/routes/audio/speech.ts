import { createFileRoute } from '@tanstack/react-router'

import { handleAudioSpeechApiPost } from '#/lib/ai/audio-api.server'

export const Route = createFileRoute('/audio/speech')({
  server: {
    handlers: {
      POST: ({ request }) => handleAudioSpeechApiPost(request),
    },
  },
})
