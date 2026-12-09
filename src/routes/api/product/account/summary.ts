import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/product/account/summary')({
  server: {
    handlers: {
      GET: async ({ request }) =>
        (await import('#/lib/sub2api-account-summary.server')).handleSub2ApiAccountSummaryRequest(request),
    },
  },
})
