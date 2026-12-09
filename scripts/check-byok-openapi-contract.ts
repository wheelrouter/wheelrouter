import { existsSync, readFileSync } from 'node:fs'
import { createOpenApiDocument } from '../src/lib/openapi-contract.server'

const failures: Array<string> = []

const openapi = read('src/lib/openapi-contract.server.ts')
const byokServer = read('src/lib/byok.server.ts')
const document = createOpenApiDocument('http://localhost:3000') as {
  paths: Record<string, any>
}

requireIncludes(openapi, [
  'const byokProviderSlugSchema',
  '"deepgram"',
  '"meta"',
  '"x-speakeasy-unknown-values": "allow"',
  'function byokProviderQueryParam()',
  'byokProviderSlugSchema',
])

requireIncludes(byokServer, [
  'const supportedProviders = [',
  'openai',
  'anthropic',
  'listOpenRouterByokCredentialsForUser',
])

const runtimeSupportedProviders = extractSupportedProviders(byokServer)
for (const provider of ['deepgram', 'meta']) {
  if (runtimeSupportedProviders.includes(provider)) {
    failures.push(
      `${provider} must remain query-contract only until BYOK write support is implemented`,
    )
  }
}

const byokListOperation = document.paths['/byok']?.get
const byokCreateSchema =
  document.paths['/byok']?.post?.requestBody?.content?.['application/json']
    ?.schema
const byokUpdateSchema =
  document.paths['/byok/{id}']?.patch?.requestBody?.content?.[
    'application/json'
  ]?.schema
const providerParameter = byokListOperation?.parameters?.find(
  (parameter: any) => parameter.name === 'provider',
)
const providerSchema = providerParameter?.schema

if (!providerParameter) {
  failures.push('GET /byok is missing provider query parameter')
} else {
  if (providerParameter.in !== 'query') {
    failures.push('GET /byok provider parameter must be a query parameter')
  }

  if (providerSchema?.type !== 'string') {
    failures.push('GET /byok provider schema must be a string')
  }

  for (const provider of ['deepgram', 'meta']) {
    if (!providerSchema?.enum?.includes(provider)) {
      failures.push(`GET /byok provider schema is missing ${provider}`)
    }
  }

  if (providerSchema?.['x-speakeasy-unknown-values'] !== 'allow') {
    failures.push('GET /byok provider schema must allow unknown future slugs')
  }
}

for (const [operation, schema] of [
  ['POST /byok', byokCreateSchema],
  ['PATCH /byok/{id}', byokUpdateSchema],
] as const) {
  const filter = schema?.properties?.allowed_api_key_hashes
  if (!filter) {
    failures.push(`${operation} is missing allowed_api_key_hashes`)
  } else if (
    !Array.isArray(filter.type) ||
    !filter.type.includes('array') ||
    !filter.type.includes('null') ||
    filter.items?.type !== 'string'
  ) {
    failures.push(`${operation} allowed_api_key_hashes schema is invalid`)
  }
}

if (failures.length > 0) {
  console.error('BYOK OpenAPI contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('BYOK OpenAPI contract passed.')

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

function extractSupportedProviders(contents: string) {
  const match = contents.match(
    /const supportedProviders = \[([\s\S]*?)\] as const/,
  )
  if (!match) {
    failures.push('supportedProviders declaration is missing')
    return []
  }

  return Array.from(match[1].matchAll(/["']([^"']+)["']/g)).map(
    ([, provider]) => provider,
  )
}
