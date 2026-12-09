import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const openapi = read('src/lib/openapi-contract.server.ts')
const server = read('src/lib/usage.server.ts')
const test = read('src/lib/usage-generation.test.ts')

requireIncludes(openapi, [
  'const generationResponseSchema',
  '"data_region"',
  'data_region: { type: ["string", "null"] }',
  '"get /generation": [200, 401, 402, 404, 429, 500, 502, 524, 529]',
])

requireIncludes(server, [
  'formatGenerationMetadata',
  'data_region: null',
])

requireIncludes(test, [
  'data_region: null',
])

if (failures.length > 0) {
  console.error('Generation data_region contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Generation data_region contract passed.')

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
