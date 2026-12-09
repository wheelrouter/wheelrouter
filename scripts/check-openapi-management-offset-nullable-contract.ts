import { createOpenApiDocument } from '../src/lib/openapi-contract.server'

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
            minimum?: number
            nullable?: boolean
            type?: string | Array<string>
          }
        }>
      }
    >
  >
}
const failures: Array<string> = []

const operations = [
  ['GET', '/byok'],
  ['GET', '/guardrails'],
  ['GET', '/guardrails/assignments/keys'],
  ['GET', '/guardrails/assignments/members'],
  ['GET', '/guardrails/{id}/assignments/keys'],
  ['GET', '/guardrails/{id}/assignments/members'],
  ['GET', '/keys'],
  ['GET', '/observability/destinations'],
  ['GET', '/organization/members'],
  ['GET', '/workspaces'],
] as const

for (const [method, path] of operations) {
  const operation = document.paths[path]?.[method.toLowerCase()]
  const offset = operation?.parameters?.find(
    (parameter) => parameter.in === 'query' && parameter.name === 'offset',
  )

  if (!offset) {
    failures.push(`${method} ${path} is missing offset query parameter`)
    continue
  }

  if (
    offset.schema?.type !== 'integer' ||
    offset.schema.nullable !== true ||
    offset.schema.minimum !== 0
  ) {
    failures.push(
      `${method} ${path} offset should use OpenRouter nullable integer shape`,
    )
  }
}

if (failures.length > 0) {
  console.error('OpenAPI management offset nullable contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log(
  `OpenAPI management offset nullable contract passed (${operations.length} operations).`,
)
