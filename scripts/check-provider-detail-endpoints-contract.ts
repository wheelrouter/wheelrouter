import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const route = read('src/routes/providers_.$provider.tsx')
const i18n = read('src/lib/i18n.tsx')
const styles = read('src/styles.css')

requireIncludes(route, [
  "import { listGatewayModelEndpointRows } from '#/lib/ai/model-endpoints'",
  'createPlaygroundSearch',
  'listGatewayModelEndpointRows(model, { provider: provider.id })',
  'summarizeProviderEndpoints',
  'data-provider-detail-endpoints="true"',
  'data-provider-endpoint-matrix="true"',
  "t('providerDetail.endpointMatrix')",
  "t('providerDetail.availableEndpoints')",
  "t('providerDetail.routingPolicies')",
  'endpoint.pricing.input_per_million_usd',
  'endpoint.latency_last_30m.p50',
  'endpoint.zero_data_retention',
  'endpoint.shared_credits',
  'providerOnly: provider.id',
  '`/api/v1/models/${model.id}/endpoints?provider=${provider.id}`',
])

requireIncludes(i18n, [
  '"providerDetail.endpoints"',
  '"providerDetail.bestLatency"',
  '"providerDetail.availableEndpoints"',
  '"providerDetail.lowestInput"',
  '"providerDetail.lowestOutput"',
  '"providerDetail.routingPolicies"',
  '"providerDetail.endpointMatrix"',
  '"providerDetail.providersApi"',
])

requireIncludes(styles, [
  '.provider-detail-endpoint-summary',
  '.provider-detail-heading-row',
  '.provider-endpoint-table',
  '.provider-endpoint-actions',
])

if (failures.length > 0) {
  console.error('Provider detail endpoints contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Provider detail endpoints contract passed.')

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
