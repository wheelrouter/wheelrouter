import { createFileRoute } from '@tanstack/react-router'

import { readOptionalQueryString } from '#/lib/http-json'

export const Route = createFileRoute('/api/usage/export')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { exportUsageCsvForCurrentUser } = await import(
          '#/lib/usage.server'
        )
        const url = new URL(request.url)
        const { searchParams } = url
        const csv = await exportUsageCsvForCurrentUser({
          from: readOptionalQueryString(searchParams.get('from'), 32),
          provider: readOptionalQueryString(searchParams.get('provider'), 80),
          query: readOptionalQueryString(searchParams.get('q'), 120),
          status: readOptionalQueryString(searchParams.get('status'), 40),
          to: readOptionalQueryString(searchParams.get('to'), 32),
          workspace: readOptionalQueryString(
            searchParams.get('workspace'),
            120,
          ),
        })
        const date = new Date().toISOString().slice(0, 10)

        return new Response(csv, {
          headers: {
            'content-disposition': `attachment; filename="ai-gateway-usage-${date}.csv"`,
            'content-type': 'text/csv; charset=utf-8',
          },
        })
      },
    },
  },
})
