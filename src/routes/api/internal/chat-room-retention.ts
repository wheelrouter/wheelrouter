import { createFileRoute } from '@tanstack/react-router'

import { handleChatRoomRetentionSchedulerRequest } from '#/lib/chat-room-retention-scheduler-api.server'

export const Route = createFileRoute('/api/internal/chat-room-retention')({
  server: {
    handlers: {
      GET: ({ request }) => handleChatRoomRetentionSchedulerRequest(request),
      POST: ({ request }) => handleChatRoomRetentionSchedulerRequest(request),
    },
  },
})
