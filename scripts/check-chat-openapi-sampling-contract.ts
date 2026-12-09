import { containsSourceFragment } from './lib/source-contract'
import { existsSync, readFileSync } from 'node:fs'
import { createOpenApiDocument } from '../src/lib/openapi-contract.server'

const failures: Array<string> = []

const openapi = read('src/lib/openapi-contract.server.ts')
const validation = read('src/lib/ai/chat-request-validation.ts')
const adapter = read('src/lib/provider-adapters/chat-completions.server.ts')
const document = createOpenApiDocument('http://localhost:3000') as {
  paths: Record<string, any>
}

requireIncludes(openapi, [
  'min_p: {',
  'reasoning_effort: {',
  '"max"',
  'repetition_penalty: {',
  'top_a: {',
  'top_k: {',
  'server_tool_use_details: {',
  'fallbacks: {',
  'debug: { $ref: "#/components/schemas/ChatDebugOptions" }',
])

const requestSchema =
  document.paths['/chat/completions']?.post?.requestBody?.content?.[
    'application/json'
  ]?.schema

if (!requestSchema?.properties) {
  failures.push('Chat completions request schema is missing')
} else {
  for (const [field, type] of [
    ['frequency_penalty', 'number'],
    ['logit_bias', 'object'],
    ['max_completion_tokens', 'integer'],
    ['max_tokens', 'integer'],
    ['presence_penalty', 'number'],
    ['seed', 'integer'],
    ['temperature', 'number'],
    ['top_logprobs', 'integer'],
    ['top_p', 'number'],
  ] as const) {
    const property = requestSchema.properties[field]
    const types = Array.isArray(property?.type)
      ? property.type
      : [property?.type]
    const isNullable =
      property?.nullable === true || types.includes('null')

    if (!types.includes(type) || !isNullable) {
      failures.push(
        `Chat request ${field} should use nullable ${type} OpenAPI semantics`,
      )
    }
  }
}

requireIncludes(validation, [
  "input: body.min_p",
  "input: body.top_a",
  "input: body.top_k",
  "input: body.repetition_penalty",
  "typeof body.reasoning_effort !== 'undefined'",
])

requireIncludes(adapter, [
  'min_p: minP',
  'reasoning_effort: _reasoningEffort',
  'repetition_penalty: _repetitionPenalty',
  'top_a: _topA',
  'top_k: topK',
  'shouldForwardParam',
  'supportedParameters',
])

if (failures.length > 0) {
  console.error('Chat OpenAPI sampling contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Chat OpenAPI sampling contract passed.')

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`)
    return ''
  }

  return readFileSync(path, 'utf8')
}

function requireIncludes(contents: string, needles: Array<string>) {
  for (const needle of needles) {
    if (!containsSourceFragment(contents, needle)) {
      failures.push(`missing ${JSON.stringify(needle)}`)
    }
  }
}
