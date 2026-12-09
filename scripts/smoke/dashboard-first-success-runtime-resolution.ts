import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import { getAuthCookie } from './auth.ts'
import { baseUrl, configureFetchProxy } from './http.ts'

type Check = {
  name: string
  passed: boolean
  value?: unknown
}

const jsonArtifactPath =
  '.artifacts/automation/openrouter-dashboard-first-success-runtime-resolution-smoke.json'
const markdownArtifactPath =
  '.artifacts/automation/openrouter-dashboard-first-success-runtime-resolution-smoke.md'
const csvArtifactPath =
  '.artifacts/automation/openrouter-dashboard-first-success-runtime-resolution-smoke.csv'
const checks: Array<Check> = []
const expectedEntrypoints = [
  '/dashboard#billing',
  '/dashboard#byok',
  '/dashboard#api-keys',
  '/dashboard#usage',
] as const

configureFetchProxy()

const cookie = await getAuthCookie({})
const readinessResponse = await fetch(`${baseUrl}/api/onboarding/readiness`, {
  headers: { cookie },
})
record('readiness_status', readinessResponse.status === 200, {
  status: readinessResponse.status,
})

const readiness = readinessResponse.ok
  ? ((await readinessResponse.json()) as Record<string, unknown>)
  : {}
const firstSuccessSmoke = asRecord(readiness.first_success_smoke)
const runtimeResolution = asRecord(
  firstSuccessSmoke.runtime_resolution_contract,
)
const dashboardEntrypoints = Array.isArray(runtimeResolution.dashboard_entrypoints)
  ? runtimeResolution.dashboard_entrypoints
  : []

record(
  'readiness_exposes_runtime_resolution_contract',
  runtimeResolution.object === 'personal_first_success_runtime_resolution_contract',
  runtimeResolution,
)
record(
  'readiness_runtime_resolution_has_recovery_entrypoints',
  expectedEntrypoints.every((href) => dashboardEntrypoints.includes(href)),
  dashboardEntrypoints,
)
record(
  'readiness_runtime_resolution_names_quota_blocker',
  Array.isArray(runtimeResolution.expected_blocker_codes) &&
    runtimeResolution.expected_blocker_codes.includes('insufficient_quota'),
  runtimeResolution.expected_blocker_codes,
)

const dashboardResponse = await fetch(`${baseUrl}/dashboard`, {
  headers: { cookie },
  redirect: 'manual',
})
record('dashboard_authenticated_status', dashboardResponse.status === 200, {
  status: dashboardResponse.status,
})
const dashboardHtml = dashboardResponse.ok ? await dashboardResponse.text() : ''

record(
  'dashboard_serializes_runtime_resolution_panel_contract',
  includesHtmlOrSerializedSelector(
    dashboardHtml,
    'data-personal-onboarding-first-success-runtime-resolution="ready"',
  ),
)
for (const href of expectedEntrypoints) {
  record(
    `dashboard_runtime_resolution_serializes_${href.replace('/dashboard#', '')}`,
    dashboardHtml.includes(`href="${href}"`) ||
      dashboardHtml.includes(`href=\\"${href}\\"`) ||
      dashboardHtml.includes(`"${href}"`),
    href,
  )
}
record(
  'dashboard_runtime_resolution_surfaces_next_action',
  dashboardHtml.includes('resolve_provider_quota_or_byok_before_live_first_success'),
)

const failed = checks.filter((check) => !check.passed)
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  checks,
  checked_at: new Date().toISOString(),
  entry_urls: ['/dashboard', '/dashboard#billing', '/dashboard#byok'],
  object: 'dashboard_first_success_runtime_resolution_smoke',
  ready: failed.length === 0,
  status: failed.length === 0 ? 'passed' : 'failed',
  summary: {
    failed_checks: failed.length,
    passed_checks: checks.length - failed.length,
    total_checks: checks.length,
  },
}

writeJson(jsonArtifactPath, artifact)
writeText(markdownArtifactPath, renderMarkdown())
writeText(csvArtifactPath, renderCsv())

if (failed.length > 0) {
  console.error('Dashboard first-success runtime resolution smoke failed:')
  for (const check of failed) {
    console.error(`- ${check.name}`)
  }
  process.exit(1)
}

console.log('Dashboard first-success runtime resolution smoke passed.')

function record(name: string, passed: boolean, value?: unknown) {
  checks.push({ name, passed, value })
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function includesHtmlOrSerializedSelector(html: string, selector: string) {
  return (
    html.includes(selector) ||
    html.includes(selector.replaceAll('"', '\\"')) ||
    html.includes(selector.replaceAll('"', '&quot;'))
  )
}

function writeJson(path: string, value: unknown) {
  writeText(path, `${JSON.stringify(value, null, 2)}\n`)
}

function writeText(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, value)
}

function renderMarkdown() {
  return [
    '# Dashboard First Success Runtime Resolution Smoke',
    '',
    `- Status: ${artifact.status}`,
    `- Ready: ${artifact.ready}`,
    '',
    '| Check | Passed |',
    '| --- | --- |',
    ...checks.map((check) => `| ${check.name} | ${check.passed ? 'yes' : 'no'} |`),
    '',
  ].join('\n')
}

function renderCsv() {
  return [
    'name,passed,value',
    ...checks.map((check) =>
      [
        csvEscape(check.name),
        check.passed ? 'true' : 'false',
        csvEscape(check.value === undefined ? '' : JSON.stringify(check.value)),
      ].join(','),
    ),
    '',
  ].join('\n')
}

function csvEscape(value: string) {
  return `"${value.replaceAll('"', '""')}"`
}
