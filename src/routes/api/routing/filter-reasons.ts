import { createFileRoute } from '@tanstack/react-router'

import {
  routeDiagnosticHeaders,
  routeFilterReasonCatalog,
} from '#/lib/routing-policy/route-filter-reasons'

export const Route = createFileRoute('/api/routing/filter-reasons')({
  server: {
    handlers: {
      GET: handleGet,
    },
  },
})

async function handleGet() {
  // Public catalog endpoint: SDKs, support tooling, and docs can use the same
  // stable reason-code contract that runtime metadata and routing simulations
  // return, avoiding copy drift between product surfaces.
  return Response.json({
    object: 'list',
    data: routeFilterReasonCatalog,
    response_headers: routeDiagnosticHeaders,
  })
}
