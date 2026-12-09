import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const openapi = read('src/lib/openapi-contract.server.ts')
const server = read('src/lib/classifications-api.server.ts')
const route = read('src/routes/classifications/task.ts')

requireIncludes(openapi, [
  'const taskClassificationResponseSchema',
  'required: ["data"]',
  '"as_of"',
  '"classifications"',
  '"macro_categories"',
  '"window_days"',
  '"tag"',
  '"display_name"',
  '"macro_category"',
  '"usage_share"',
  '"category_usage_share"',
  '"category_token_share"',
  'required: ["id", "tag_usage_share", "tag_token_share"]',
  '"/classifications/task": {',
  'operationId: "getTaskClassifications"',
  'summary: "Task classification market share"',
  'tags: ["Classifications"]',
  'security: bearerSecurity',
  'queryParam("window", "Market-share window."',
  'enum: ["7d"]',
  'responses: jsonResponses(taskClassificationResponseSchema)',
  '"get /classifications/task": [200, 400, 401, 429, 500]',
  '"get /classifications/task": ["Classifications"]',
  '"get /classifications/task": "Task classification market share"',
])

requireIncludes(server, [
  'handleTaskClassificationsRequest',
  'authenticateApiRequest(request)',
  'gatewayModels',
  "window !== '7d'",
  'tag_usage_share',
  'category_token_share',
  'macro_categories',
  'window_days: 7',
])

requireIncludes(route, [
  "createFileRoute('/classifications/task')",
  'handleTaskClassificationsRequest',
])

if (failures.length > 0) {
  console.error('Classifications OpenAPI contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Classifications OpenAPI contract passed.')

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
