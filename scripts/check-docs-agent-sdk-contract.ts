import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const docs = read('src/routes/docs.tsx')
const styles = read('src/styles.css')

requireIncludes(docs, [
  'data-docs-agent-sdk="true"',
  'id="agent-sdk"',
  'data-docs-agent-sdk-example="true"',
  'href="#agent-sdk"',
  "hash: 'agent-sdk'",
  'agentCards',
  'agentCode',
  'A standalone gateway-owned Agent SDK package is still planned',
  'const tools = [{',
  'tool_choice: "auto"',
  'role: "tool"',
  'response_format: { type: "json_object" }',
])

requireIncludes(styles, [
  '.docs-agent-sdk',
  '.docs-agent-grid',
  'grid-template-columns: repeat(4, minmax(0, 1fr));',
])

if (countOccurrences(docs, '{renderDeveloperJourneyLink(step)}') !== 1) {
  failures.push('developer journey should render one CTA per step')
}

if (failures.length > 0) {
  console.error('Docs Agent SDK contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Docs Agent SDK contract passed.')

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

function countOccurrences(contents: string, needle: string) {
  return contents.split(needle).length - 1
}
