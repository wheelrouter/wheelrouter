import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/product/auth/two-factor')({
  server: {
    handlers: {
      POST: async ({ request }) =>
        (await import('#/lib/sub2api-user-auth.server')).handleSub2ApiTwoFactorRequest(request),
    },
  },
})
