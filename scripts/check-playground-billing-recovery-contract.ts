import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const route = read('src/routes/playground.tsx')
const helper = read('src/lib/first-call-recovery.ts')
const i18n = read('src/lib/i18n.tsx')
const styles = read('src/styles.css')
const contracts = read('scripts/check-contracts.ts')
const packageJson = read('package.json')
const controlledProvider = read('scripts/smoke/personal-first-success-controlled-provider.ts')
const runtimeSmoke = read('scripts/smoke/billing-recovery-runtime.ts')
const browserSmoke = read(
  'scripts/smoke/playground-failure-recovery-browser.mjs',
)
const failureCopy = sliceBetween(
  route,
  'function copyFailureRecoveryJson()',
  'function buildFirstSuccessSupportHandoff(',
)

requireIncludes(route, [
  "object: 'playground_failure_recovery'",
  "recovery_kind:",
  'next_fix:',
  'classifyPlaygroundFailure',
  'buildPlaygroundFailureNextFix',
  'buildPlaygroundBillingRecoveryItems',
  "from '#/lib/first-call-recovery'",
  'classifyFirstCallFailure',
  'buildFirstCallRecoveryItems',
  'fetchPlaygroundBalance',
  'data-playground-failure-recovery=',
  'data-playground-failure-next-fix="true"',
  'data-playground-billing-recovery="true"',
  'data-playground-billing-recovery-item',
  'generation_id: generationId',
  'route_diagnostics: buildPlaygroundFailureRouteDiagnostics(',
  'buildPlaygroundFailureUsageHref(generationId)',
  'normalizePlaygroundFailureIdentifier(errorCode)',
  "page_path: '/playground'",
  'data-playground-failure-usage-evidence="true"',
])

requireExcludes(route, [
  "'x-gateway-byok-credential-id'",
  'support_message: message',
])
requireExcludes(failureCopy, ['page_url: window.location.href'])

requireIncludes(helper, [
  '402 insufficient_credits',
  'low_balance auto_top_up',
  '429 quota_exceeded',
  '429 provider_quota_byok',
  'generation_activity',
  '404 model_not_found',
  '/dashboard#billing',
  '/dashboard#byok',
  '/dashboard#usage',
  '/dashboard#workspaces',
  '/models',
  "status === 429",
  "return 'quota'",
])

requireIncludes(i18n, [
  '"playground.failureRecoveryTitle"',
  '"playground.failureRecoveryCode"',
  '"playground.failureNextFixLabel"',
  '"playground.failureNextFix.credits"',
  '"playground.failureNextFix.model_scope"',
  '"playground.billingRecoveryTitle"',
  '"playground.billingRecoveryCreditsTitle"',
  '"playground.billingRecoveryAutoTopUpTitle"',
  '"playground.billingRecoveryBudgetTitle"',
  '"playground.billingRecoveryByokTitle"',
  '"playground.billingRecoveryModelTitle"',
  '"playground.billingRecoveryUsageTitle"',
  '"playground.failureRecoveryTitle": "修复这次 Playground 请求"',
  '"playground.failureNextFixLabel": "下一步修复"',
  '"playground.billingRecoveryTitle": "Credits 与账单检查"',
  '"playground.billingRecoveryByokTitle": "BYOK 服务商额度"',
  '"playground.billingRecoveryUsageTitle": "用量证据"',
])

requireIncludes(styles, [
  '.playground-failure-next-fix',
  '.playground-billing-recovery',
  '.playground-billing-recovery-items',
  '.playground-billing-recovery-item',
  '.playground-billing-recovery-item.is-ready',
])

requireIncludes(packageJson, [
  '"playground-billing-recovery:check"',
  'scripts/check-playground-billing-recovery-contract.ts',
  '"smoke:billing-recovery-runtime"',
  '"smoke:playground-failure-recovery-browser"',
])

requireIncludes(browserSmoke, [
  "page.route('**/api/chat/completions*'",
  "navigator.clipboard.readText()",
  "packet.generation_id === generationId",
  "packet.route_diagnostics?.attempts?.length === 2",
  "packet.route_diagnostics?.is_byok === true",
  "packet.error_code === 'unknown'",
  "packet.page_path === '/playground'",
  'hasForbiddenKey(packet)',
  'containsSentinel(clipboardText)',
])

requireIncludes(controlledProvider, [
  'process.argv.includes(\n  "--billing-recovery-runtime",\n)',
  '"scripts/smoke/billing-recovery-runtime.ts"',
  '"billing-recovery-runtime"',
])

requireIncludes(runtimeSmoke, [
  'billing_recovery_zero_balance_returns_402',
  'billing_recovery_402_routes_to_dashboard_billing',
  'billing_recovery_rejection_precedes_provider_usage_and_debit',
  'billing_recovery_top_up_allows_same_request',
  'billing_recovery_success_creates_one_generation_and_debit',
  'billing_recovery_runtime_rows_are_removed',
])

requireIncludes(contracts, [
  'Playground billing recovery contract',
  'scripts/check-playground-billing-recovery-contract.ts',
])

if (failures.length > 0) {
  console.error('Playground billing recovery contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Playground billing recovery contract passed.')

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

function requireExcludes(contents: string, needles: Array<string>) {
  for (const needle of needles) {
    if (contents.includes(needle)) {
      failures.push(`forbidden ${JSON.stringify(needle)}`)
    }
  }
}

function sliceBetween(contents: string, start: string, end: string) {
  const startIndex = contents.indexOf(start)
  const endIndex = contents.indexOf(end, startIndex)

  if (startIndex < 0 || endIndex < 0) {
    failures.push(`missing slice ${JSON.stringify(start)} -> ${JSON.stringify(end)}`)
    return ''
  }

  return contents.slice(startIndex, endIndex)
}
