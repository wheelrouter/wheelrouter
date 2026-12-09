import { existsSync, readFileSync } from 'node:fs'
import { createOpenApiDocument } from '../src/lib/openapi-contract.server'

const failures: Array<string> = []

const openapi = read('src/lib/openapi-contract.server.ts')
const server = read('src/lib/analytics-api.server.ts')
const metaRoute = read('src/routes/analytics/meta.ts')
const queryRoute = read('src/routes/analytics/query.ts')
const document = createOpenApiDocument('http://localhost:3000') as {
  paths: Record<string, any>
}

requireIncludes(openapi, [
  'const analyticsMetaResponseSchema',
  'const analyticsQueryRequestSchema',
  'const analyticsQueryResponseSchema',
  'classifier_dimensions: { type: "array", items: { type: "string" } }',
  'classifier_filters: {',
  '"/analytics/meta": {',
  'operationId: "getAnalyticsMeta"',
  '"/analytics/query": {',
  'operationId: "queryAnalytics"',
  'required: ["metrics"]',
  'required: ["data", "metadata"]',
  '"get /analytics/meta": [200, 401, 403, 500]',
  '"post /analytics/query": [200, 400, 401, 403, 408, 500]',
  '"get /analytics/meta": ["Analytics"]',
  '"post /analytics/query": ["Analytics"]',
])

requireIncludes(server, [
  'handleAnalyticsMetaRequest',
  'handleAnalyticsQueryRequest',
  'authenticateApiRequest(request)',
  'metrics must be a non-empty array.',
  'classifier_dimensions:',
  'classifier_filters:',
  'metadata:',
])
requireIncludes(metaRoute, ["createFileRoute('/analytics/meta')"])
requireIncludes(queryRoute, ["createFileRoute('/analytics/query')"])

const analyticsQuerySchema =
  document.paths['/analytics/query']?.post?.requestBody?.content?.[
    'application/json'
  ]?.schema

if (!analyticsQuerySchema?.properties) {
  failures.push('/analytics/query request schema is missing')
} else {
  for (const propertyName of ['classifier_dimensions', 'classifier_filters']) {
    if (!analyticsQuerySchema.properties[propertyName]) {
      failures.push(`/analytics/query is missing ${propertyName}`)
    }
  }

  if (analyticsQuerySchema.properties.classifier_dimensions?.items?.type !== 'string') {
    failures.push('classifier_dimensions should be an array of strings')
  }

  if (
    analyticsQuerySchema.properties.classifier_filters?.items
      ?.additionalProperties !== true
  ) {
    failures.push('classifier_filters should accept object filter entries')
  }
}

if (failures.length > 0) {
  console.error('Analytics OpenAPI contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Analytics OpenAPI contract passed.')

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`)
    return ''
  }

  return readFileSync(path, 'utf8')
}

function requireIncludes(contents: string, needles: Array<string>) {
  for (const needle of needles) {
    if (!contents.includes(needle)) {
      failures.push(`missing ${JSON.stringify(needle)}`)
    }
  }
}
