import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const openapi = read('src/lib/openapi-contract.server.ts')
const server = read('src/lib/ai/image-api.server.ts')
const imagesRoute = read('src/routes/images.ts')
const modelsRoute = read('src/routes/images/models.ts')
const endpointsRoute = read('src/routes/images/models/$author/$slug/endpoints.ts')

requireIncludes(openapi, [
  'const imageGenerationRequestSchema',
  'const imageGenerationResponseSchema',
  'const imageModelListResponseSchema',
  'const imageModelEndpointsResponseSchema',
  '"/images": {',
  'operationId: "createImages"',
  'requestBody: jsonRequestBody(imageGenerationRequestSchema)',
  '...streamableJsonResponses(imageGenerationResponseSchema)',
  '"/images/models": {',
  '"listImageModels"',
  '"/images/models/{author}/{slug}/endpoints": {',
  'operationId: "listImageModelEndpoints"',
  'required: ["model", "prompt"]',
  'required: ["b64_json"]',
  'required: [',
  '"post /images": [200, 400, 401, 402, 403, 404, 413, 429, 500, 502, 524, 529]',
  '"413": {',
  'Payload Too Large - Request payload exceeds size limits.',
  '"get /images/models": [200, 500]',
  '"get /images/models/{author}/{slug}/endpoints": [200, 404, 500]',
  '"post /images": ["Images"]',
  '"get /images/models": ["Images"]',
  '"get /images/models/{author}/{slug}/endpoints": ["Images"]',
])

requireIncludes(server, [
  'handleImageGenerationApiPost',
  'handleImageModelsListRequest',
  'handleImageModelEndpointsRequest',
  'authenticateInferenceApiRequest(request)',
  'prompt is required.',
  'model is required.',
  'Image generation is part of the OpenRouter-compatible API surface',
  'unsupported_openrouter_endpoint',
])

requireIncludes(imagesRoute, ["createFileRoute('/images')"])
requireIncludes(modelsRoute, ["createFileRoute('/images/models')"])
requireIncludes(endpointsRoute, [
  "createFileRoute('/images/models/$author/$slug/endpoints')",
])

if (failures.length > 0) {
  console.error('Images OpenAPI contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Images OpenAPI contract passed.')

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
