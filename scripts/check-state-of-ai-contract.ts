import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const route = read('src/routes/state-of-ai.tsx')
const i18n = read('src/lib/i18n.tsx')
const discovery = read('src/lib/public-discovery.server.ts')
const styles = read('src/styles.css')

requireIncludes(route, [
  "createFileRoute('/state-of-ai')",
  "createLocaleAlternateLinks('/state-of-ai')",
  'gatewayModels.length',
  'gatewayProviders.length',
  'data-state-ai-metrics="true"',
  'data-state-ai-signals="true"',
  'data-state-ai-sources="true"',
  "to=\"/rankings\"",
  "to=\"/models\"",
  "to=\"/providers\"",
  "to=\"/data\"",
  "to=\"/status\"",
  'hash="rankings-daily"',
  'to="/datasets"',
  'model.pricing.inputPerMillionUsd === 0',
  "hasValue(model.capabilities.input, 'image')",
  "hasValue(model.supportedParameters, 'tools')",
])

if (route.includes('href="/datasets/rankings-daily"')) {
  failures.push('State of AI must route users through the authenticated dataset exporter')
}

requireIncludes(i18n, [
  '"common.stateOfAi"',
  '"stateAi.title"',
  '"stateAi.signalRankingsBody"',
  '"stateAi.openStatus"',
])

requireIncludes(discovery, ["'/state-of-ai'"])

requireIncludes(styles, [
  '.state-ai-page',
  '.state-ai-metrics',
  '.state-ai-grid',
  '.state-ai-sources',
])

if (failures.length > 0) {
  console.error('State of AI contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('State of AI contract passed.')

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
