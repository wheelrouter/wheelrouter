import { readFile } from 'node:fs/promises'

import { createLlmsFullTxt } from '#/lib/llms-docs.server'
import { PROVIDER_INCIDENT_LIST_LIMITS } from '#/lib/provider-incidents.server'

const failures: Array<string> = []

function expect(condition: unknown, message: string) {
  if (!condition) {
    failures.push(message)
  }
}

async function read(path: string) {
  return readFile(new URL(`../${path}`, import.meta.url), 'utf8')
}

const [
  incidentCollectionRoute,
  incidentItemRoute,
  incidentResolveRoute,
  publicStatusRoute,
  publicStatusRssRoute,
  publicStatusApi,
  openApiContract,
  statusPageRoute,
  apiReferenceRoute,
  docsRoute,
] = await Promise.all([
  read('src/routes/api/v1/status/incidents.ts'),
  read('src/routes/api/v1/status/incidents/$id.ts'),
  read('src/routes/api/v1/status/incidents/$id/resolve.ts'),
  read('src/routes/api/status.ts'),
  read('src/routes/api/status/rss.ts'),
  read('src/lib/public-status-api.server.ts'),
  read('src/lib/openapi-contract.server.ts'),
  read('src/routes/status.tsx'),
  read('src/routes/api-reference.tsx'),
  read('src/routes/docs.tsx'),
])

expect(
  PROVIDER_INCIDENT_LIST_LIMITS.default === 50,
  'Provider incident list default limit should remain 50',
)
expect(
  PROVIDER_INCIDENT_LIST_LIMITS.max === 100,
  'Provider incident list max limit should remain 100',
)

for (const method of ['GET', 'POST'] as const) {
  expect(
    incidentCollectionRoute.includes(`${method}:`),
    `/api/v1/status/incidents should expose ${method}`,
  )
}

for (const method of ['DELETE', 'GET', 'PATCH'] as const) {
  expect(
    incidentItemRoute.includes(`${method}:`),
    `/api/v1/status/incidents/{id} should expose ${method}`,
  )
}

expect(
  incidentResolveRoute.includes('POST:'),
  '/api/v1/status/incidents/{id}/resolve should expose POST',
)
expect(
  publicStatusRoute.includes("createFileRoute('/api/status')"),
  '/api/status should expose public machine-readable status',
)
expect(
  publicStatusRssRoute.includes("createFileRoute('/api/status/rss')"),
  '/api/status/rss should expose public status RSS',
)
expect(
  publicStatusApi.includes("generated_at") &&
    publicStatusApi.includes("version: 'v1'") &&
    publicStatusApi.includes('publicStatusLinks(baseUrl)'),
  '/api/status should include response freshness and schema version metadata',
)
expect(
  publicStatusApi.includes("'cache-control': 'no-store'"),
  '/api/status should prevent stale monitor responses with cache-control: no-store',
)
expect(
  publicStatusApi.includes('publicStatusLinkHeader(baseUrl') &&
    publicStatusApi.includes('rel="alternate"') &&
    publicStatusApi.includes('rel="up"'),
  '/api/status should advertise related JSON/RSS/status-page surfaces through Link headers',
)
expect(
  publicStatusApi.includes('application/rss+xml') &&
    publicStatusApi.includes('renderPublicStatusRss'),
  '/api/status/rss should render an RSS feed from the public status source',
)
expect(
  statusPageRoute.includes('href="/api/status"') &&
    statusPageRoute.includes('href="/api/status/rss"') &&
    statusPageRoute.includes("href: '/status'") &&
    statusPageRoute.includes("rel: 'canonical'") &&
    statusPageRoute.includes("type: 'application/json'") &&
    statusPageRoute.includes("type: 'application/rss+xml'") &&
    statusPageRoute.includes("property: 'og:title'") &&
    statusPageRoute.includes("name: 'twitter:card'") &&
    statusPageRoute.includes("type: 'application/ld+json'") &&
    statusPageRoute.includes("'@type': 'WebAPI'") &&
    statusPageRoute.includes("t('status.machineReadable')") &&
    statusPageRoute.includes("t('status.machineReadableBody')"),
  'Public status page should expose, explain, and advertise machine-readable JSON/RSS feeds with social and structured metadata',
)
const docsShell = await read('src/components/docs/DocsQuickstart.tsx')
const apiDocument = await read('src/components/docs/ApiReferenceDocument.tsx')
expect(
  docsRoute.includes('<DocsQuickstart') &&
    apiReferenceRoute.includes('<ApiReferenceDocument') &&
    apiDocument.includes('<DocsQuickstart') &&
    docsShell.includes('href={href("/status")}') &&
    docsShell.includes('t("common.status")'),
  'Docs and API Reference should link back to the public Status page',
)
expect(
  openApiContract.includes('PublicStatusResponse') &&
    openApiContract.includes('getPublicStatusRss') &&
    openApiContract.includes('"status_page"') &&
    openApiContract.includes('"cache-control"') &&
    openApiContract.includes('RFC 8288 links') &&
    openApiContract.includes('enum: ["healthy", "ready", "slow", "degraded"]'),
  'OpenAPI should document public status metadata, links, RSS, headers, and incident severity enum',
)

for (const descriptionKey of [
  'endpointStatusJson',
  'endpointStatusRss',
  'endpointStatusIncidentsList',
  'endpointStatusIncidentsCreate',
  'endpointStatusIncidentsGet',
  'endpointStatusIncidentsUpdate',
  'endpointStatusIncidentsResolve',
  'endpointStatusIncidentsDelete',
]) {
  expect(
    apiReferenceRoute.includes(`apiReference.${descriptionKey}`),
    `API Reference should include ${descriptionKey}`,
  )
}

for (const docsSnippet of [
  'curl -X POST http://localhost:3000/api/v1/status/incidents',
  'curl "http://localhost:3000/api/v1/status/incidents?provider=openai&status=active&limit=25&offset=0"',
  'curl http://localhost:3000/api/v1/status/incidents/{id}',
  'curl -X PATCH http://localhost:3000/api/v1/status/incidents/{id}',
  'curl -X POST http://localhost:3000/api/v1/status/incidents/{id}/resolve',
  'curl -X DELETE http://localhost:3000/api/v1/status/incidents/{id}',
  'curl http://localhost:3000/api/status',
  'curl http://localhost:3000/api/status/rss',
  '`generated_at` and `version` identify response freshness and schema version',
  '`links.self`, `links.rss`, and `links.status_page` make related status surfaces discoverable',
  '`cache-control: no-store` prevents monitors from reading stale outage state',
  '`link` response headers advertise alternate JSON/RSS formats and the human status page',
  '`/api/status/rss` exposes the same incident feed for RSS readers and status monitors',
]) {
  expect(docsRoute.includes(docsSnippet), `Docs should include: ${docsSnippet}`)
}

const llmsFull = createLlmsFullTxt('https://gateway.example')

expect(
  llmsFull.includes('GET|POST /api/v1/status/incidents'),
  'llms-full should document collection incident methods',
)
expect(
  llmsFull.includes('/api/status'),
  'llms-full should document public status JSON',
)
expect(
  llmsFull.includes('/api/status/rss'),
  'llms-full should document public status RSS',
)
expect(
  llmsFull.includes('GET|PATCH|DELETE /api/v1/status/incidents/{id}'),
  'llms-full should document item incident methods',
)
expect(
  llmsFull.includes('limit` defaults to 50 and is capped at 100'),
  'llms-full should document incident pagination defaults',
)
expect(
  llmsFull.includes('responses include `total` plus `has_more`'),
  'llms-full should document incident pagination response fields',
)

if (failures.length > 0) {
  console.error('Incident contract check failed:')

  for (const failure of failures) {
    console.error(`- ${failure}`)
  }

  process.exit(1)
}

console.log('Incident contract check passed: routes, docs, and pagination verified.')
