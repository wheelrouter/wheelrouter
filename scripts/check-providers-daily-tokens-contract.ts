import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const providersRoute = read('src/routes/providers.tsx')
const usageServer = read('src/lib/usage.server.ts')
const i18n = read('src/lib/i18n.tsx')
const styles = read('src/styles.css')

requireIncludes(usageServer, [
  'listPublicProviderStatus',
  'totalTokens: sql<number>`coalesce(sum(${usageEvent.totalTokens}), 0)::int`',
  'totalTokens: row?.totalTokens ?? 0',
])

requireIncludes(providersRoute, [
  'maxVisibleTokens',
  'completedDayTokens',
  'providers.summaryTokens',
  'providers.sortTokens',
  'providers.completedDayTokens',
  'providers.tokenShare',
  'providers.requestShare',
  'formatCompactNumber(metrics?.totalTokens ?? 0)',
])
requireMatches(providersRoute, [
  /useState<ProviderSort>\(\s*search\.sort\s*===\s*["']models["']\s*\|\|\s*search\.sort\s*===\s*["']tokens["']\s*\?\s*search\.sort\s*:\s*["']tokens["']\s*,?\s*\)/,
  /sort\s*!==\s*["']tokens["']/,
  /type\s+ProviderSort\s*=\s*(?:\|\s*)?["']tokens["']\s*\|\s*["']models["']\s*\|\s*["']input["']\s*\|\s*["']context["']\s*\|\s*["']traffic["']\s*\|\s*["']latency["']/s,
  /filters\.sort\s*===\s*["']models["']\s*\?\s*["']models["']\s*:\s*undefined/,
  /case\s+["']tokens["']\s*:/,
])

requireIncludes(i18n, [
  '"providers.summaryTokens"',
  '"providers.summaryTokensBody"',
  '"providers.sortTokens"',
  '"providers.completedDayTokens"',
  '"providers.tokenShare"',
  '"providers.requestShare"',
])

requireIncludes(styles, [
  '.provider-traffic.secondary',
  '.provider-traffic.secondary .provider-traffic-bar',
])

if (failures.length > 0) {
  console.error('Providers daily-token contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Providers daily-token contract passed.')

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

function requireMatches(contents: string, patterns: Array<RegExp>) {
  for (const pattern of patterns) {
    if (!pattern.test(contents)) {
      failures.push(`missing source pattern ${pattern}`)
    }
  }
}
