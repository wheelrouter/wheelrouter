import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/product/auth/session')({
  server: {
    handlers: {
      GET: async ({ request }) =>
        (await import('#/lib/sub2api-user-auth.server')).handleSub2ApiSessionRequest(request),
    },
  },
})
