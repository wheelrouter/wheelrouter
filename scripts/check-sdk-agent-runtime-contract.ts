import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const sdk = read('src/components/docs/ClientSdkDocument.tsx')
const i18n = read('src/lib/i18n.tsx')
const styles = read('src/components/docs/api-sdk-documents.css')

requireIncludes(sdk, [
  'data-sdk-agent-runtime="true"',
  'id="agent-runtime"',
  'data-sdk-agent-runtime-example="true"',
  'Application agent runtime',
  'tools,',
  'tool_choice: "auto"',
  'role:"tool"',
  'step, time, and spending limits',
  '/docs/agent-sdk/overview',
])

requireIncludes(i18n, [
  '"sdk.agentEyebrow"',
  '"sdk.agentTitle"',
  '"sdk.agentBody"',
  '"sdk.agentDocsAction"',
  '"sdk.agentToolLoop"',
  '"sdk.agentRouting"',
  '"sdk.agentBoundary"',
  'The standalone Agent SDK package is still planned',
  '独立 Agent SDK 包仍在计划中',
])

requireIncludes(styles, [
  '.dq-document-table',
  'border-collapse: collapse;',
])

if (failures.length > 0) {
  console.error('SDK Agent runtime contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('SDK Agent runtime contract passed.')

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
