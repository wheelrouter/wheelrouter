import { existsSync, readFileSync } from 'node:fs'
import { createOpenApiDocument } from '../src/lib/openapi-contract.server'

const failures: Array<string> = []

const openapi = read('src/lib/openapi-contract.server.ts')
const runtime = read('src/lib/ai/model-catalog-query.server.ts')
const tests = read('src/lib/ai/model-discovery-api.server.test.ts')
const document = createOpenApiDocument('http://localhost:3000') as {
  paths: Record<
    string,
    Record<
      string,
      {
        parameters?: Array<{
          in?: string
          name?: string
          schema?: {
            nullable?: boolean
            type?: string | Array<string>
          }
        }>
      }
    >
  >
}

const expectedOpenRouterModelParams = [
  'arch',
  'category',
  'context',
  'distillable',
  'input_modalities',
  'max_price',
  'min_price',
  'max_age_days',
  'max_agentic_index',
  'max_coding_index',
  'max_intelligence_index',
  'max_output_price',
  'max_tool_success_rate',
  'min_age_days',
  'min_agentic_index',
  'min_coding_index',
  'min_intelligence_index',
  'min_output_price',
  'min_tool_success_rate',
  'model_authors',
  'output_modalities',
  'providers',
  'q',
  'region',
  'sort',
  'supported_parameters',
  'zdr',
]

const nullableNumberFilters = [
  'max_price',
  'min_price',
  'max_agentic_index',
  'max_coding_index',
  'max_intelligence_index',
  'max_output_price',
  'max_tool_success_rate',
  'min_agentic_index',
  'min_coding_index',
  'min_intelligence_index',
  'min_output_price',
  'min_tool_success_rate',
]

const nullableIntegerFilters = ['max_age_days', 'min_age_days']

requireIncludes(openapi, [
  'function openRouterModelListParameters()',
  'function nullableNumberQuerySchema()',
  'function nullableIntegerQuerySchema()',
  'paths["/models"].get.parameters = openRouterModelListParameters()',
  '"/api/v1/models": {',
  'parameters: [',
  '...modelCatalogFilterParameters()',
  'modelCatalogFilterParameters()',
  '"marketing/seo"',
  '"distillable"',
  '"most-popular"',
  '"top-weekly"',
  '"pricing-low-to-high"',
  '"pricing-high-to-low"',
  '"context-high-to-low"',
  '"throughput-high-to-low"',
  '"latency-low-to-high"',
  '"intelligence-high-to-low"',
  '"coding-high-to-low"',
  '"agentic-high-to-low"',
  '"design-arena-elo-high-to-low"',
  'queryParam("region"',
  'enum: ["eu"]',
  'queryParam("zdr"',
  'enum: ["true"]',
])

requireIncludes(runtime, [
  'const openRouterCategories = new Set',
  "url.searchParams.get('providers')",
  "url.searchParams.get('max_price')",
  "url.searchParams.get('min_price')",
  "url.searchParams.get('min_context') ?? url.searchParams.get('context')",
  "value !== 'audio'",
  '...openRouterProviders',
])

requireIncludes(tests, [
  'accepts OpenRouter root model query parameters without rejecting SDK clients',
  'category=programming',
  'input_modalities=audio',
  'context=128000',
  'max_price=10',
  'providers=openai,unknown-host',
  'sort=most-popular',
  'distillable=true',
  'zdr=true',
  'region=eu',
])

const functionStart = openapi.indexOf('function openRouterModelListParameters()')
const nextFunctionStart = openapi.indexOf(
  'function openRouterActivityParameters()',
  functionStart,
)
const functionBody =
  functionStart >= 0 && nextFunctionStart > functionStart
    ? openapi.slice(functionStart, nextFunctionStart)
    : ''

for (const parameterName of expectedOpenRouterModelParams) {
  const parameterPattern = new RegExp(
    `queryParam\\(\\s*"${escapeRegExp(parameterName)}"`,
  )
  if (!parameterPattern.test(functionBody)) {
    failures.push(`/models OpenAPI parameters missing ${parameterName}`)
  }
}

const modelOperation = document.paths['/models']?.get

for (const parameterName of nullableNumberFilters) {
  assertNullableModelFilter(modelOperation, parameterName, 'number')
}

for (const parameterName of nullableIntegerFilters) {
  assertNullableModelFilter(modelOperation, parameterName, 'integer')
}

const orderedNames = Array.from(
  functionBody.matchAll(/queryParam\(\s*"([^"]+)"/g),
  (match) => match[1],
)

if (orderedNames.join(',') !== expectedOpenRouterModelParams.join(',')) {
  failures.push(
    `/models OpenAPI parameter order drifted: expected ${expectedOpenRouterModelParams.join(
      ', ',
    )}, got ${orderedNames.join(', ')}`,
  )
}

if (failures.length > 0) {
  console.error('Models OpenAPI parameters contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Models OpenAPI parameters contract passed.')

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

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function assertNullableModelFilter(
  operation: {
    parameters?: Array<{
      in?: string
      name?: string
      schema?: {
        nullable?: boolean
        type?: string | Array<string>
      }
    }>
  } | undefined,
  parameterName: string,
  expectedType: 'integer' | 'number',
) {
  const parameter = operation?.parameters?.find(
    (entry) => entry.in === 'query' && entry.name === parameterName,
  )

  if (!parameter) {
    failures.push(`/models OpenAPI parameters missing ${parameterName}`)
    return
  }

  if (
    parameter.schema?.type !== expectedType ||
    parameter.schema.nullable !== true
  ) {
    failures.push(
      `/models ${parameterName} should use OpenRouter nullable ${expectedType} query schema`,
    )
  }
}
