import { createFileRoute } from '@tanstack/react-router'

import {
  readOptionalFiniteNumber,
  readOptionalQueryString,
} from '#/lib/http-json'

export const Route = createFileRoute('/api/activity/events')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { listUsageEventsPageForCurrentUser } = await import(
          '#/lib/usage.server'
        )
        const url = new URL(request.url)
        const { searchParams } = url

        return Response.json(
          await listUsageEventsPageForCurrentUser({
            from: readOptionalQueryString(searchParams.get('from'), 32),
            generation: readOptionalQueryString(searchParams.get('generation'), 120),
            limit: readOptionalFiniteNumber(searchParams.get('limit')),
            page: readOptionalFiniteNumber(searchParams.get('page')),
            provider: readOptionalQueryString(searchParams.get('provider'), 80),
            query: readOptionalQueryString(searchParams.get('q'), 120),
            status: readOptionalQueryString(searchParams.get('status'), 40),
            to: readOptionalQueryString(searchParams.get('to'), 32),
            workspace: readOptionalQueryString(
              searchParams.get('workspace'),
              120,
            ),
          }),
        )
      },
    },
  },
})
