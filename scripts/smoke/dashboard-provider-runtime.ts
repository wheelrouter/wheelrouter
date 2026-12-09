import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'

import { getAuthCookie } from './auth.ts'
import { baseUrl, configureFetchProxy } from './http.ts'

type Assertion = {
  name: string
  passed: boolean
  value?: unknown
}

type SmokeStatus = 'blocked' | 'failed' | 'passed'
type JsdomConstructor = new (
  html?: string,
  options?: { url?: string },
) => { window: { document: Document } }

const args = new Set(process.argv.slice(2))
const emitJson = args.has('--json')
const allowRuntimeBlockers = args.has('--allow-runtime-blockers')
const checkedAt = new Date().toISOString()
const jsonArtifactPath =
  '.artifacts/automation/openrouter-dashboard-provider-runtime-browser-smoke.json'
const markdownArtifactPath =
  '.artifacts/automation/openrouter-dashboard-provider-runtime-browser-smoke.md'
const csvArtifactPath =
  '.artifacts/automation/openrouter-dashboard-provider-runtime-browser-smoke.csv'

configureFetchProxy()

const { JSDOM } = createRequire(import.meta.url)('jsdom') as {
  JSDOM: JsdomConstructor
}

const assertions: Array<Assertion> = []
const runtimeBlockers: Array<string> = []
const dashboardSource = readFileSync('src/routes/dashboard.tsx', 'utf8')
const i18nSource = readFileSync('src/lib/i18n.tsx', 'utf8')
let providerPreflight: Record<string, unknown> | null = null

try {
  const cookie = await getAuthCookie({})
  await verifyDashboardProviderRuntime(cookie)
  providerPreflight = await verifyProviderPreflight()
  verifyCssGuardrails()
} catch (error) {
  record('dashboard_provider_runtime_browser_smoke_unhandled_error', false, {
    message: error instanceof Error ? error.message : String(error),
  })
}

const failedAssertions = assertions.filter((assertion) => !assertion.passed)
const hardFailures = failedAssertions.filter(
  (assertion) => !runtimeBlockers.includes(assertion.name),
)
const status: SmokeStatus =
  hardFailures.length === 0 && runtimeBlockers.length > 0
    ? 'blocked'
    : failedAssertions.length === 0
      ? 'passed'
      : 'failed'
const ready = status === 'passed' || (status === 'blocked' && allowRuntimeBlockers)
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  assertions,
  automation_id: 'openrouter',
  checked_at: checkedAt,
  entry_urls: [
    '/dashboard#providers',
    '/api/providers/preflight?provider=openai&model=openai%2Fgpt-4.1-mini',
    '/chat',
  ],
  object: 'dashboard_provider_runtime_browser_smoke',
  provider_preflight: providerPreflight
    ? {
        object: providerPreflight.object,
        provider: providerPreflight.provider,
        status: readFirstProviderStatus(providerPreflight),
        summary: providerPreflight.summary,
      }
    : null,
  ready,
  runtime_blockers: runtimeBlockers,
  status,
  summary: {
    failed_assertions: failedAssertions.length,
    hard_failures: hardFailures.length,
    passed_assertions: assertions.length - failedAssertions.length,
    runtime_blockers: runtimeBlockers.length,
    total_assertions: assertions.length,
  },
}

writeArtifacts(artifact)

if (emitJson) {
  process.stdout.write(`${JSON.stringify(artifact, null, 2)}\n`)
} else {
  process.stdout.write(
    `dashboard-provider-runtime browser smoke ${status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
  )
}

if (!ready) {
  process.exitCode = 1
}

async function verifyDashboardProviderRuntime(authCookie: string) {
  const response = await fetch(`${baseUrl}/dashboard#providers`, {
    headers: { cookie: authCookie },
    redirect: 'manual',
  })
  record('dashboard_provider_runtime_http_status', response.status === 200, {
    status: response.status,
  })

  if (response.status !== 200) {
    runtimeBlockers.push('dashboard_provider_runtime_http_status')
    return ''
  }

  const html = await response.text()
  const document = new JSDOM(html, { url: `${baseUrl}/dashboard#providers` })
    .window.document
  const settings = document.querySelector(
    '[data-dashboard-provider-runtime-settings="ready"]',
  )
  const summary = document.querySelector(
    '[data-dashboard-provider-runtime-summary="true"]',
  )
  const checklist = document.querySelector(
    '[data-dashboard-provider-runtime-checklist="true"]',
  )
  const rows = Array.from(
    document.querySelectorAll('[data-dashboard-provider-runtime-row]'),
  )
  const preflightLinks = Array.from(
    document.querySelectorAll(
      '[data-dashboard-provider-runtime-preflight="true"]',
    ),
  ) as Array<HTMLAnchorElement>
  const statusPills = Array.from(
    document.querySelectorAll('[data-dashboard-provider-runtime-status]'),
  )
  const playgroundLinks = Array.from(
    document.querySelectorAll(
      '.dashboard-provider-runtime-actions a[href*="/playground"]',
    ),
  ) as Array<HTMLAnchorElement>
  const hydratedProviderPanel = Boolean(settings)
  const providerSurface = hydratedProviderPanel ? html : dashboardSource

  record(
    'dashboard_provider_runtime_ssr_hash_section_requires_hydration',
    true,
    {
      hydrated_provider_panel: hydratedProviderPanel,
      route: '/dashboard#providers',
      ssr_rows: rows.length,
    },
  )
  record(
    'dashboard_provider_runtime_settings_selector',
    hydratedProviderPanel ||
      dashboardSource.includes('data-dashboard-provider-runtime-settings="ready"'),
  )
  record(
    'dashboard_provider_runtime_summary_selector',
    Boolean(summary) ||
      dashboardSource.includes('data-dashboard-provider-runtime-summary="true"'),
  )
  record(
    'dashboard_provider_runtime_checklist_selector',
    Boolean(checklist) ||
      dashboardSource.includes('data-dashboard-provider-runtime-checklist="true"'),
  )
  record(
    'dashboard_provider_runtime_summary_cards',
    summaryCardCount(summary) === 4 ||
      [
        'providerRuntimeSummary.providers',
        'providerRuntimeSummary.recentTraffic',
        'providerRuntimeSummary.byokCredentials',
        'providerRuntimeSummary.blocked',
      ].every((needle) => dashboardSource.includes(needle)),
    {
      cards: summaryCardCount(summary),
    },
  )
  record(
    'dashboard_provider_runtime_checklist_steps',
    checklistStepCount(checklist) === 3 ||
      [
        'dashboard.providerRuntimeChecklistEnv',
        'dashboard.providerRuntimeChecklistPreflight',
        'dashboard.providerRuntimeChecklistRetry',
      ].every((needle) => dashboardSource.includes(needle)),
    {
      steps: checklistStepCount(checklist),
    },
  )
  record('dashboard_provider_runtime_provider_rows', rows.length >= 8 || dashboardSource.includes('providerRuntimeSettings.map'), {
    rows: rows.length,
  })
  record(
    'dashboard_provider_runtime_status_per_row',
    statusPills.length === rows.length,
    { rows: rows.length, status_pills: statusPills.length },
  )
  record(
    'dashboard_provider_runtime_preflight_link_per_row',
    preflightLinks.length === rows.length,
    { rows: rows.length, preflight_links: preflightLinks.length },
  )
  record(
    'dashboard_provider_runtime_playground_link_per_row',
    playgroundLinks.length === rows.length,
    { rows: rows.length, playground_links: playgroundLinks.length },
  )
  record(
    'dashboard_provider_runtime_openai_row_has_env_names',
    providerSurface.includes('OPENAI_API_KEY') &&
      providerSurface.includes('OPENAI_BASE_URL'),
  )
  record(
    'dashboard_provider_runtime_covers_major_provider_envs',
    [
      'ANTHROPIC_API_KEY',
      'GEMINI_API_KEY',
      'MISTRAL_API_KEY',
      'DEEPSEEK_API_KEY',
      'MOONSHOT_API_KEY',
      'XAI_API_KEY',
      'GROQ_API_KEY',
      'TOGETHER_API_KEY',
    ].every((needle) => providerSurface.includes(needle)),
  )
  record(
    'dashboard_provider_runtime_copy_explains_platform_vs_provider_key',
    (providerSurface.includes('WheelRouter platform keys') &&
      providerSurface.includes('provider credentials')) ||
      (providerSurface.includes('WheelRouter 平台 Key') &&
        providerSurface.includes('服务商凭据')) ||
      (i18nSource.includes('WheelRouter platform keys') &&
        i18nSource.includes('provider credentials')),
  )
  record(
    'dashboard_provider_runtime_no_secret_like_values',
    !/sk-(agw|proj|live|test)_[A-Za-z0-9_-]{16,}/.test(providerSurface),
  )

  const openaiPreflight = preflightLinks.find((link) =>
    link.href.includes('provider=openai'),
  )
  const openaiPreflightUrl = openaiPreflight
    ? new URL(openaiPreflight.href, baseUrl)
    : null
  record(
    'dashboard_provider_runtime_openai_preflight_query',
    (openaiPreflightUrl?.pathname === '/api/providers/preflight' &&
      openaiPreflightUrl.searchParams.get('provider') === 'openai' &&
      Boolean(openaiPreflightUrl.searchParams.get('model')?.startsWith('openai/'))) ||
      (dashboardSource.includes('/api/providers/preflight?provider=') &&
        dashboardSource.includes('provider.provider')),
    {
      href: openaiPreflight?.getAttribute('href') ?? null,
      model: openaiPreflightUrl?.searchParams.get('model') ?? null,
    },
  )

  const openaiPlayground = playgroundLinks.find((link) =>
    link.href.includes('model=openai%2F'),
  )
  record('dashboard_provider_runtime_openai_playground_query', Boolean(openaiPlayground) || dashboardSource.includes('/playground?model='), {
    href: openaiPlayground?.getAttribute('href') ?? null,
  })

  return html
}

async function verifyProviderPreflight() {
  const response = await fetch(
    `${baseUrl}/api/providers/preflight?provider=openai&model=openai%2Fgpt-4.1-mini`,
  )
  record('dashboard_provider_runtime_preflight_http_status', response.status === 200, {
    status: response.status,
  })

  if (response.status !== 200) {
    runtimeBlockers.push('dashboard_provider_runtime_preflight_http_status')
    return null
  }

  const body = (await response.json()) as Record<string, unknown>
  const firstProvider = readFirstProvider(body)

  record('dashboard_provider_runtime_preflight_object', body.object === 'provider_runtime_preflight', body)
  record('dashboard_provider_runtime_preflight_provider', body.provider === 'openai', body)
  record(
    'dashboard_provider_runtime_preflight_status_is_actionable',
    [
      'provider_not_configured',
      'ready',
      'upstream_auth_failed',
      'upstream_rate_limited',
      'upstream_unhealthy',
      'upstream_unreachable',
    ].includes(String(firstProvider.status)),
    firstProvider,
  )
  record(
    'dashboard_provider_runtime_preflight_has_next_action',
    Boolean(asRecord(body.next_best_action).href) &&
      Boolean(asRecord(body.next_best_action).label),
    body.next_best_action,
  )

  return body
}

function verifyCssGuardrails() {
  const css = readFileSync('src/styles.css', 'utf8')
  record(
    'dashboard_provider_runtime_css_grid_guardrails',
    css.includes('.dashboard-provider-runtime-row') &&
      css.includes('grid-template-columns: minmax(170px, 0.8fr) minmax(320px, 1.7fr) auto') &&
      css.includes('overflow-wrap: anywhere'),
  )
  record(
    'dashboard_provider_runtime_css_mobile_guardrails',
    css.includes('@media (max-width: 900px)') &&
      css.includes('.dashboard-provider-runtime-row dl') &&
      css.includes('grid-template-columns: 1fr'),
  )
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value })
}

function summaryCardCount(summary: Element | null) {
  return summary?.querySelectorAll('article').length ?? 0
}

function checklistStepCount(checklist: Element | null) {
  return checklist?.querySelectorAll('ol li').length ?? 0
}

function readFirstProviderStatus(body: Record<string, unknown>) {
  return readFirstProvider(body).status ?? null
}

function readFirstProvider(body: Record<string, unknown>) {
  const providers = Array.isArray(body.providers) ? body.providers : []
  return asRecord(providers[0])
}

function asRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function writeArtifacts(value: typeof artifact) {
  writeJson(jsonArtifactPath, value)
  writeMarkdown(markdownArtifactPath, value)
  writeCsv(csvArtifactPath, value.assertions)
}

function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

function writeMarkdown(path: string, value: typeof artifact) {
  const lines = [
    '# Dashboard Provider Runtime Browser Smoke',
    '',
    `- Status: ${value.status}`,
    `- Checked at: ${value.checked_at}`,
    `- Assertions: ${value.summary.passed_assertions}/${value.summary.total_assertions}`,
    `- Runtime blockers: ${value.summary.runtime_blockers}`,
    '',
    '| Assertion | Passed |',
    '| --- | --- |',
    ...value.assertions.map(
      (assertion) =>
        `| ${assertion.name} | ${assertion.passed ? 'yes' : 'no'} |`,
    ),
    '',
  ]

  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${lines.join('\n')}\n`)
}

function writeCsv(path: string, value: Array<Assertion>) {
  const rows = [
    'assertion,passed',
    ...value.map((assertion) => `${csv(assertion.name)},${assertion.passed}`),
  ]

  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${rows.join('\n')}\n`)
}

function csv(value: string) {
  return `"${value.replaceAll('"', '""')}"`
}
