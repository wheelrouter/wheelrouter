import { existsSync, readFileSync } from 'node:fs'
import { createOpenApiDocument } from '../src/lib/openapi-contract.server'

const failures: Array<string> = []

const openapi = read('src/lib/openapi-contract.server.ts')
const server = read('src/lib/benchmarks-api.server.ts')
const route = read('src/routes/benchmarks.ts')
const document = createOpenApiDocument('http://localhost:3000') as {
  paths: Record<string, any>
}

requireIncludes(openapi, [
  'const benchmarkListResponseSchema',
  'required: ["data", "meta"]',
  'required: [',
  '"model_permaslug"',
  '"display_name"',
  '"intelligence_index"',
  '"coding_index"',
  '"agentic_index"',
  '"pricing"',
  '"arena"',
  '"elo"',
  '"win_rate"',
  '"avg_generation_time_ms"',
  '"tournament_stats"',
  '"as_of"',
  '"version"',
  '"source_url"',
  '"citation"',
  '"model_count"',
  '"task_type"',
  'benchmarkPricingSchema()',
  '"/benchmarks": {',
  'operationId: "getBenchmarks"',
  'summary: "List Benchmarks"',
  'tags: ["Benchmarks"]',
  'security: bearerSecurity',
  'queryParam("source", "Benchmark source."',
  'queryParam("task_type", "Benchmark task type."',
  'queryParam("arena", "Design Arena scope."',
  'responses: jsonResponses(benchmarkListResponseSchema)',
  '"get /benchmarks": [200, 400, 401, 429, 500]',
  '"get /benchmarks": ["Benchmarks"]',
  '"get /benchmarks": "List Benchmarks"',
])

const benchmarkParameters =
  document.paths['/benchmarks']?.get?.parameters ?? []
const maxResultsParameter = benchmarkParameters.find(
  (parameter: { name?: string }) => parameter.name === 'max_results',
)

if (
  maxResultsParameter?.in !== 'query' ||
  maxResultsParameter?.schema?.type !== 'integer' ||
  maxResultsParameter?.schema?.minimum !== 1
) {
  failures.push(
    'Benchmarks max_results should be an integer query parameter with minimum 1',
  )
}

requireIncludes(server, [
  'handleBenchmarksListRequest',
  'authenticateApiRequest(request)',
  'gatewayModels',
  'artificial-analysis',
  'design-arena',
  'model_permaslug',
  'intelligence_index',
  'tournament_stats',
  'max_results',
])

requireIncludes(route, [
  "createFileRoute('/benchmarks')",
  'handleBenchmarksListRequest',
])

if (failures.length > 0) {
  console.error('Benchmarks OpenAPI contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Benchmarks OpenAPI contract passed.')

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
