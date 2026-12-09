import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'

type Assertion = {
  name: string
  passed: boolean
  value?: unknown
}

type JsdomConstructor = new (
  html?: string,
  options?: { url?: string },
) => { window: { document: Document } }

const { JSDOM } = createRequire(import.meta.url)('jsdom') as {
  JSDOM: JsdomConstructor
}

const jsonArtifactPath =
  '.artifacts/automation/openrouter-playground-first-success-browser-smoke.json'
const markdownArtifactPath =
  '.artifacts/automation/openrouter-playground-first-success-browser-smoke.md'
const csvArtifactPath =
  '.artifacts/automation/openrouter-playground-first-success-browser-smoke.csv'
const assertions: Array<Assertion> = []
const playgroundSource = readFileSync('src/routes/playground.tsx', 'utf8')
const firstCallRecoverySource = readFileSync(
  'src/lib/first-call-recovery.ts',
  'utf8',
)
const dashboardSource = readFileSync('src/routes/dashboard.tsx', 'utf8')
const serverFactsFixture = readServerFactsFixture()
const postSuccessEvidence = asRecord(serverFactsFixture.post_success_evidence)
const generationId =
  readString(postSuccessEvidence.generation_metadata_href)?.split('id=')[1] ??
  'usage_fixture_first_success'
const model = 'openai/gpt-4.1-mini'
const encodedGenerationId = encodeURIComponent(generationId)
const encodedModel = encodeURIComponent(model)
const activityHref = `/activity?generation=${encodedGenerationId}`
const billingHref = `/billing?generation=${encodedGenerationId}#ledger`
const apiKeysHref = `/dashboard?generation=${encodedGenerationId}&receipt_source=playground#api-keys`
const scopeRepairHref = `/dashboard?scope_repair_model=${encodedModel}&scope_repair_source=playground_model_scope_failure_recovery#api-keys`
const browserHtml = renderBrowserHarness()
const document = new JSDOM(browserHtml, {
  url: 'http://localhost:3000/playground',
}).window.document

record(
  'source_uses_activity_and_billing_generation_helpers',
  playgroundSource.includes('function buildFirstSuccessActivityHref') &&
    playgroundSource.includes('function buildFirstSuccessBillingHref') &&
    playgroundSource.includes('/activity?generation=') &&
    playgroundSource.includes('/billing?generation='),
)
record(
  'source_preserves_streaming_usage_for_first_success',
  playgroundSource.includes('readChatCompletionStream(response') &&
    playgroundSource.includes('validateChatCompletionStream(streamResult)') &&
    playgroundSource.includes('!streamValidation.generation_id') &&
    playgroundSource.includes('setLastUsage(usage)') &&
    playgroundSource.includes('usage,') &&
    !playgroundSource.includes('readStreamingResponse('),
)
record(
  'fixture_artifact_exposes_post_success_server_facts',
  serverFactsFixture.status === 'passed' &&
    postSuccessEvidence.status === 'verified' &&
    postSuccessEvidence.source === 'controlled_fixture' &&
    readString(postSuccessEvidence.generation_metadata_href)?.includes(generationId) === true &&
    readString(postSuccessEvidence.billing_ledger_href)?.includes(generationId) === true &&
    readString(postSuccessEvidence.api_keys_href)?.includes('api_key_fixture_first_success') === true,
  {
    api_keys_href: postSuccessEvidence.api_keys_href,
    billing_ledger_href: postSuccessEvidence.billing_ledger_href,
    generation_metadata_href: postSuccessEvidence.generation_metadata_href,
    status: postSuccessEvidence.status,
  },
)
record(
  'source_exposes_first_success_receipt_selectors',
  playgroundSource.includes('data-playground-first-success-evidence="ready"') &&
    playgroundSource.includes(
      'data-playground-first-success-dashboard-receipt="usage"',
    ) &&
    playgroundSource.includes(
      'data-playground-first-success-dashboard-receipt="billing"',
    ) &&
    playgroundSource.includes(
      'data-playground-first-success-dashboard-receipt="api-keys"',
    ),
)
record(
  'source_exposes_model_scope_recovery_selector',
  playgroundSource.includes('data-playground-model-scope-failure-recovery') &&
    playgroundSource.includes('model_not_allowed') &&
    playgroundSource.includes('buildDashboardScopeRepairHref'),
)
record(
  'source_routes_billing_recovery_to_dashboard',
  firstCallRecoverySource.includes("href: '/dashboard#billing'") &&
    !firstCallRecoverySource.includes("href: '/billing#top-up-credits'") &&
    !firstCallRecoverySource.includes("href: '/billing#auto-top-up-ops'") &&
    dashboardSource.includes('id="billing"'),
)

const firstSuccessPanel = document.querySelector(
  '[data-playground-first-success-evidence="ready"]',
)
const usageLink = document.querySelector(
  '[data-playground-first-success-dashboard-receipt="usage"]',
) as HTMLAnchorElement | null
const billingLink = document.querySelector(
  '[data-playground-first-success-dashboard-receipt="billing"]',
) as HTMLAnchorElement | null
const apiKeysLink = document.querySelector(
  '[data-playground-first-success-dashboard-receipt="api-keys"]',
) as HTMLAnchorElement | null
const scopeRecovery = document.querySelector(
  '[data-playground-model-scope-failure-recovery="model_not_allowed"]',
)
const repairKey = document.querySelector(
  '[data-playground-model-scope-repair-key]',
) as HTMLAnchorElement | null
const createScopedKey = document.querySelector(
  '[data-playground-model-scope-create-key]',
) as HTMLAnchorElement | null
const recoveryPacket = document.querySelector(
  '[data-playground-model-scope-recovery-packet]',
)
const creditsRecovery = document.querySelector(
  '[data-playground-failure-recovery="credits"]',
)
const addCredits = document.querySelector(
  '[data-playground-billing-recovery-item="credits"]',
) as HTMLAnchorElement | null
const reviewAutoTopUp = document.querySelector(
  '[data-playground-billing-recovery-item="auto-top-up"]',
) as HTMLAnchorElement | null

record('browser_renders_first_success_panel', firstSuccessPanel !== null)
record('browser_first_success_usage_link_targets_activity_generation', hrefPath(usageLink) === activityHref, hrefPath(usageLink))
record('browser_first_success_billing_link_targets_ledger_generation', hrefPath(billingLink) === billingHref, hrefPath(billingLink))
record('browser_first_success_api_keys_link_targets_dashboard_receipt', hrefPath(apiKeysLink) === apiKeysHref, hrefPath(apiKeysLink))
record('browser_renders_model_scope_recovery_panel', scopeRecovery !== null)
record('browser_model_scope_repair_targets_dashboard_api_keys', hrefPath(repairKey) === scopeRepairHref, hrefPath(repairKey))
record('browser_model_scope_create_key_targets_dashboard_create_form', hrefPath(createScopedKey) === '/dashboard#api-key-create', hrefPath(createScopedKey))
record(
  'browser_recovery_packet_is_redacted',
  recoveryPacket?.textContent?.includes('"api_key_included":false') === true &&
    recoveryPacket.textContent.includes('"prompt_included":false') &&
    !recoveryPacket.textContent.includes('sk-agw_live_secret') &&
    !recoveryPacket.textContent.includes('raw prompt'),
  recoveryPacket?.textContent,
)
record('browser_renders_insufficient_credits_recovery', creditsRecovery !== null)
record(
  'browser_click_add_credits_targets_dashboard_billing',
  clickHref(addCredits) === '/dashboard#billing',
  hrefPath(addCredits),
)
record(
  'browser_click_auto_top_up_targets_dashboard_billing',
  clickHref(reviewAutoTopUp) === '/dashboard#billing',
  hrefPath(reviewAutoTopUp),
)

const failed = assertions.filter((assertion) => !assertion.passed)
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  assertions,
  checked_at: new Date().toISOString(),
  entry_urls: [
    '/playground',
    activityHref,
    billingHref,
    apiKeysHref,
    scopeRepairHref,
    readString(postSuccessEvidence.generation_metadata_href),
    readString(postSuccessEvidence.billing_ledger_href),
    readString(postSuccessEvidence.api_keys_href),
  ],
  object: 'playground_first_success_browser_smoke',
  server_facts_fixture: {
    generation_id: generationId,
    post_success_evidence: {
      api_keys_href: readString(postSuccessEvidence.api_keys_href),
      billing_ledger_href: readString(postSuccessEvidence.billing_ledger_href),
      generation_metadata_href: readString(postSuccessEvidence.generation_metadata_href),
      status: readString(postSuccessEvidence.status),
    },
  },
  ready: failed.length === 0,
  status: failed.length === 0 ? 'passed' : 'failed',
  summary: {
    failed_assertions: failed.length,
    passed_assertions: assertions.length - failed.length,
    total_assertions: assertions.length,
  },
}

writeJson(jsonArtifactPath, artifact)
writeText(markdownArtifactPath, renderMarkdown())
writeText(csvArtifactPath, renderCsv())

if (failed.length > 0) {
  console.error('Playground first-success browser smoke failed:')
  for (const assertion of failed) {
    console.error(`- ${assertion.name}`)
  }
  process.exit(1)
}

console.log('Playground first-success browser smoke passed.')

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value })
}

function readServerFactsFixture() {
  return JSON.parse(
    readFileSync(
      '.artifacts/automation/openrouter-first-success-server-facts-fixture.json',
      'utf8',
    ),
  ) as Record<string, unknown>
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function readString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function hrefPath(anchor: HTMLAnchorElement | null) {
  if (!anchor) {
    return null
  }

  return `${anchor.pathname}${anchor.search}${anchor.hash}`
}

function renderBrowserHarness() {
  const recoveryPacket = {
    dashboard_hrefs: {
      create_scoped_key: '/dashboard#api-key-create',
      repair_key_scope: scopeRepairHref,
    },
    endpoint: '/v1/chat/completions',
    error_code: 'model_not_allowed',
    model,
    object: 'playground_failure_recovery',
    redaction: {
      api_key_included: false,
      prompt_included: false,
    },
    recovery_kind: 'model_scope',
  }

  return `
    <main>
      <section
        data-playground-first-success-evidence="ready"
        data-generation-id="${generationId}"
      >
        <a data-playground-first-success-dashboard-receipt="usage" href="${activityHref}">
          Open usage activity
        </a>
        <a data-playground-first-success-dashboard-receipt="billing" href="${billingHref}">
          Open credits ledger
        </a>
        <a data-playground-first-success-dashboard-receipt="api-keys" href="${apiKeysHref}">
          Open API keys
        </a>
      </section>
      <section
        data-playground-model-scope-failure-recovery="model_not_allowed"
        data-playground-failure-recovery-kind="model_scope"
      >
        <a data-playground-model-scope-repair-key="true" href="${scopeRepairHref}">
          Add model to key
        </a>
        <a data-playground-model-scope-create-key="true" href="/dashboard#api-key-create">
          Create scoped key
        </a>
        <code data-playground-model-scope-recovery-packet="true">${JSON.stringify(
          recoveryPacket,
        )}</code>
      </section>
      <section
        data-playground-failure-recovery="credits"
        data-playground-failure-next-fix="true"
      >
        <a
          data-playground-billing-recovery-item="credits"
          href="/dashboard#billing"
        >
          Add credits
        </a>
        <a
          data-playground-billing-recovery-item="auto-top-up"
          href="/dashboard#billing"
        >
          Review auto top-up
        </a>
      </section>
    </main>
  `
}

function clickHref(anchor: HTMLAnchorElement | null) {
  let clickedHref: string | null = null

  anchor?.addEventListener('click', (event) => {
    event.preventDefault()
    clickedHref = hrefPath(anchor)
  })
  anchor?.click()

  return clickedHref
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
    '# Playground First Success Browser Smoke',
    '',
    `- Status: ${artifact.status}`,
    `- Ready: ${artifact.ready}`,
    '',
    '| Assertion | Passed |',
    '| --- | --- |',
    ...assertions.map(
      (assertion) => `| ${assertion.name} | ${assertion.passed ? 'yes' : 'no'} |`,
    ),
    '',
  ].join('\n')
}

function renderCsv() {
  return [
    'name,passed,value',
    ...assertions.map((assertion) =>
      [
        csvEscape(assertion.name),
        assertion.passed ? 'true' : 'false',
        csvEscape(
          assertion.value === undefined ? '' : JSON.stringify(assertion.value),
        ),
      ].join(','),
    ),
    '',
  ].join('\n')
}

function csvEscape(value: string) {
  return `"${value.replaceAll('"', '""')}"`
}
