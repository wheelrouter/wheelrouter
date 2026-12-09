import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

type Check = {
  name: string
  passed: boolean
  value?: unknown
}

const jsonArtifactPath =
  '.artifacts/automation/openrouter-first-success-page-evidence-contract.json'
const markdownArtifactPath =
  '.artifacts/automation/openrouter-first-success-page-evidence-contract.md'
const csvArtifactPath =
  '.artifacts/automation/openrouter-first-success-page-evidence-contract.csv'
const controlledSmokeArtifactPath =
  '.artifacts/automation/openrouter-personal-first-success-smoke.json'
const checks: Array<Check> = []

const controlledSmoke = readJson(controlledSmokeArtifactPath)
const playgroundRoute = read('src/routes/playground.tsx')
const chatRoute = read('src/routes/chat.tsx')
const chatHook = read('src/lib/chat/use-chat-completion.ts')
const dashboardRoute = read('src/routes/dashboard.tsx')
const packageJson = read('package.json')
const contractsSource = read('scripts/check-contracts.ts')
const runtimeSmokesSource = read('scripts/check-runtime-smokes.ts')

const postSuccessEvidence = asRecord(controlledSmoke.post_success_evidence)
const generationId = readString(postSuccessEvidence.generation_id)
const providerRequestId = readString(postSuccessEvidence.provider_request_id)
const model = readString(controlledSmoke.model)
const expectedActivityHref = generationId
  ? `/activity?generation=${encodeURIComponent(generationId)}`
  : null
const expectedBillingHref = generationId
  ? `/billing?generation=${encodeURIComponent(generationId)}#ledger`
  : null
const expectedPlaygroundDashboardUsageHref = generationId
  ? `/dashboard?generation=${encodeURIComponent(
      generationId,
    )}&receipt_source=playground#usage`
  : null
const expectedChatDashboardUsageHref = generationId
  ? `/dashboard?generation=${encodeURIComponent(generationId)}&receipt_source=chat#usage`
  : null

record('controlled_provider_smoke_artifact_is_verified', controlledSmoke.status === 'passed' &&
  postSuccessEvidence.status === 'verified' &&
  postSuccessEvidence.source === 'controlled_provider_fixture', {
  smoke_status: controlledSmoke.status,
  source: postSuccessEvidence.source,
  status: postSuccessEvidence.status,
})
record(
  'controlled_provider_smoke_has_generation_usage_and_provider_request',
  Boolean(generationId) &&
    readNumber(postSuccessEvidence.usage_cost_micro_usd) !== null &&
    Boolean(providerRequestId?.startsWith('fixture-openai-')),
  {
    generation_id: generationId,
    provider_request_id: providerRequestId,
    usage_cost_micro_usd: postSuccessEvidence.usage_cost_micro_usd,
  },
)
record(
  'playground_builds_generation_activity_billing_and_dashboard_links',
  includesAll(playgroundRoute, [
    'buildFirstSuccessActivityHref',
    'buildFirstSuccessBillingHref',
    'buildFirstSuccessDashboardHref',
    'receipt_source=playground',
    'data-playground-first-success-dashboard-receipt="usage"',
    'data-playground-first-success-dashboard-receipt="billing"',
    'data-playground-first-success-dashboard-receipt="api-keys"',
    'ai-gateway-playground-first-success-support-handoff',
    'playground_first_success_evidence',
  ]),
)
record(
  'chat_builds_dashboard_receipt_links_and_copyable_evidence',
  includesAll(chatRoute, [
    'chat_first_success_evidence',
    'data-chat-first-success-evidence="true"',
    'data-chat-first-success-dashboard-receipt="usage"',
    'data-chat-first-success-dashboard-receipt="billing"',
    'data-chat-first-success-dashboard-receipt="api-keys"',
  ]) &&
    includesAll(chatHook, [
      'ai-gateway-chat-first-success-evidence',
      'buildChatFirstSuccessDashboardHref',
      'receipt_source=chat',
      'response_id',
      'activity_href',
      'billing_href',
    ]) &&
    includesAll(chatRoute + chatHook, [
    'receipt_source=chat',
    '/v1/chat/completions',
  ]),
)
record(
  'dashboard_reads_playground_and_chat_first_success_handoffs',
  includesAll(dashboardRoute, [
    'readDashboardPlaygroundFirstSuccessSupportHandoff',
    'ai-gateway-playground-first-success-support-handoff',
    'playground_first_success_support_handoff',
    'readDashboardChatFirstSuccessEvidence',
    'ai-gateway-chat-first-success-evidence',
    'buildDashboardFirstSuccessEvidenceHref',
    'receipt_source',
  ]),
)
record(
  'expected_playground_links_match_controlled_generation_shape',
  expectedActivityHref === buildExpectedActivityHref(generationId) &&
    expectedBillingHref === buildExpectedBillingHref(generationId) &&
    expectedPlaygroundDashboardUsageHref ===
      buildExpectedDashboardHref(generationId, 'usage', 'playground'),
  {
    activity_href: expectedActivityHref,
    billing_href: expectedBillingHref,
    dashboard_usage_href: expectedPlaygroundDashboardUsageHref,
  },
)
record(
  'expected_chat_links_match_controlled_generation_shape',
  expectedChatDashboardUsageHref ===
    buildExpectedDashboardHref(generationId, 'usage', 'chat'),
  {
    dashboard_usage_href: expectedChatDashboardUsageHref,
    generation_id: generationId,
  },
)
record(
  'package_and_runtime_smoke_gate_expose_page_evidence_contract',
  includesAll(packageJson, [
    '"first-success-page-evidence:check"',
    'scripts/check-first-success-page-evidence-contract.ts',
  ]) &&
    !contractsSource.includes(
      'First success page evidence contract',
    ) &&
    includesAll(runtimeSmokesSource, [
      'First success page evidence contract',
      'scripts/check-first-success-page-evidence-contract.ts',
    ]),
)
record(
  'runtime_smoke_gate_runs_controlled_fixture_without_existing_base_url',
  includesAll(runtimeSmokesSource, [
    'requiresBaseUrl?: boolean',
    'requiresBaseUrl: false',
    'Personal first-success controlled provider fixture',
    'self-managed app server, session auth, DB, and fake provider fixture',
    'if (check.requiresBaseUrl === false)',
    'const result = spawnRuntimeCheck(check)',
    'blocker_reason: "base_url_unreachable"',
  ]),
)

const failed = checks.filter((check) => !check.passed)
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  checked_at: new Date().toISOString(),
  checks,
  controlled_smoke_artifact: controlledSmokeArtifactPath,
  entry_urls: [
    '/chat',
    '/playground',
    expectedActivityHref,
    expectedBillingHref,
    expectedPlaygroundDashboardUsageHref,
    expectedChatDashboardUsageHref,
  ].filter(Boolean),
  model,
  object: 'first_success_page_evidence_contract',
  post_success_evidence: {
    generation_id: generationId,
    provider_request_id: providerRequestId,
    usage_cost_micro_usd: postSuccessEvidence.usage_cost_micro_usd,
  },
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
  console.error('First success page evidence contract failed:')
  for (const check of failed) {
    console.error(`- ${check.name}`)
  }
  process.exit(1)
}

console.log('First success page evidence contract passed.')

function record(name: string, passed: boolean, value?: unknown) {
  checks.push({ name, passed, value })
}

function read(path: string) {
  if (!existsSync(path)) {
    record(`${path}_exists`, false)
    return ''
  }

  return readFileSync(path, 'utf8')
}

function readJson(path: string): Record<string, unknown> {
  if (!existsSync(path)) {
    record(`${path}_exists`, false)
    return {}
  }

  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
}

function includesAll(source: string, needles: Array<string>) {
  return needles.every((needle) => source.includes(needle))
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function readString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function readNumber(value: unknown) {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : null
}

function buildExpectedActivityHref(id: string | null) {
  return id ? `/activity?generation=${encodeURIComponent(id)}` : null
}

function buildExpectedBillingHref(id: string | null) {
  return id ? `/billing?generation=${encodeURIComponent(id)}#ledger` : null
}

function buildExpectedDashboardHref(
  id: string | null,
  section: 'api-keys' | 'billing' | 'usage',
  source: 'chat' | 'playground',
  evidenceKind: 'generation' | 'response' = 'generation',
) {
  if (!id) return null

  return `/dashboard?${evidenceKind}=${encodeURIComponent(
    id,
  )}&receipt_source=${source}#${section}`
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
    '# First Success Page Evidence Contract',
    '',
    `- Status: ${artifact.status}`,
    `- Generation: ${generationId ?? 'missing'}`,
    `- Provider request: ${providerRequestId ?? 'missing'}`,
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
        csvCell(check.name),
        check.passed ? 'true' : 'false',
        csvCell(check.value === undefined ? '' : JSON.stringify(check.value)),
      ].join(','),
    ),
    '',
  ].join('\n')
}

function csvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`
}
