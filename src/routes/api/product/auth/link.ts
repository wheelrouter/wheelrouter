import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/product/auth/link')({
  server: {
    handlers: {
      GET: async ({ request }) =>
        (await import('#/lib/sub2api-user-link.server')).handleSub2ApiUserLinkStatusRequest(request),
      POST: async ({ request }) =>
        (await import('#/lib/sub2api-user-link.server')).handleSub2ApiUserLinkRequest(request),
    },
  },
})
