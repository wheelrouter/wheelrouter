import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const openapi = read('src/lib/openapi-contract.server.ts')
const server = read('src/lib/presets-api.server.ts')
const routes = [
  read('src/routes/presets.ts'),
  read('src/routes/presets/$slug.ts'),
  read('src/routes/presets/$slug/versions.ts'),
  read('src/routes/presets/$slug/versions/$version.ts'),
].join('\n')

requireIncludes(openapi, [
  'const presetApiSummarySchema',
  'const presetApiListResponseSchema',
  'const presetApiGetResponseSchema',
  'const presetApiVersionListResponseSchema',
  'const presetApiVersionGetResponseSchema',
  '"/presets": {',
  'operationId: "listPresets"',
  'summary: "List presets"',
  '"/presets/{slug}": {',
  'operationId: "getPreset"',
  'summary: "Get a preset"',
  '"/presets/{slug}/versions": {',
  'operationId: "listPresetVersions"',
  'summary: "List versions of a preset"',
  '"/presets/{slug}/versions/{version}": {',
  'operationId: "getPresetVersion"',
  'summary: "Get a specific version of a preset"',
  '"get /presets": [200, 400, 401, 500]',
  '"get /presets/{slug}": [200, 400, 401, 404, 500]',
  '"get /presets/{slug}/versions": [200, 400, 401, 404, 500]',
  '"get /presets/{slug}/versions/{version}": [200, 400, 401, 404, 500]',
  '"get /presets": ["Presets"]',
  '"get /presets/{slug}": ["Presets"]',
  '"get /presets/{slug}/versions": ["Presets"]',
  '"get /presets/{slug}/versions/{version}": ["Presets"]',
  '"get /presets": [{ apiKey: [] }]',
])

requireIncludes(server, [
  'handleListPresetsRequest',
  'handleGetPresetRequest',
  'handleListPresetVersionsRequest',
  'handleGetPresetVersionRequest',
  'authenticatePresetReadRequest(request)',
  'toOpenRouterPreset',
  'toOpenRouterPresetVersion',
])

requireIncludes(routes, [
  "createFileRoute('/presets')",
  "createFileRoute('/presets/$slug')",
  "createFileRoute('/presets/$slug/versions')",
  "createFileRoute('/presets/$slug/versions/$version')",
])

if (failures.length > 0) {
  console.error('Presets OpenAPI contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Presets OpenAPI contract passed.')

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
