import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const openapi = read('src/lib/openapi-contract.server.ts')
const server = read('src/lib/ai/model-detail.server.ts')
const models = read('src/lib/ai/models.ts')
const route = read('src/routes/model/$author/$slug.ts')

requireIncludes(openapi, [
  'const openRouterModelDetailResponseSchema',
  'data: openRouterModelListResponseSchema.properties.data.items',
  '"/model/{author}/{slug}": {',
  'operationId: "getModel"',
  'summary: "Get a model by its slug"',
  'tags: ["Models"]',
  'security: optionalBearerSecurity',
  'pathParam("author", "Model namespace or provider author.")',
  'pathParam("slug", "Model slug.")',
  'responses: jsonResponses(openRouterModelDetailResponseSchema)',
  '"get /model/{author}/{slug}": [200, 404, 500]',
  '"get /model/{author}/{slug}": ["Models"]',
  '"get /model/{author}/{slug}": "Get a model by its slug"',
])

requireIncludes(server, [
  'handleModelDetailRequest',
  'authenticateOptionalApiRequest(request)',
  'findGatewayModel(modelId)',
  'toOpenRouterModel(model)',
  'allowedModels.includes(modelId)',
  'code: \'model_not_found\'',
])

requireIncludes(models, ['export function toOpenRouterModel'])
requireIncludes(route, [
  "createFileRoute('/model/$author/$slug')",
  'handleModelDetailRequest',
])

if (failures.length > 0) {
  console.error('Model detail OpenAPI contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Model detail OpenAPI contract passed.')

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
