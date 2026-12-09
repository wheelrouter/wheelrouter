import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Explicit audited source-only subset of scripts/check-contracts.ts. Never infer
// exclusions from missing files or turn a failing contract into a skipped check.
// See README.md in this directory for the operational exclusions.
export const SOURCE_CONTRACTS = [
  'scripts/check-production-build-artifacts.ts',
  'scripts/check-stream-accounting-audit-contract.ts',
  'scripts/check-stream-accounting-state-contract.ts',
  'scripts/check-credit-ledger-usage-debit-unique-contract.ts',
  'scripts/check-openapi-contract.ts',
  'scripts/check-dataset-contract.ts',
  'scripts/check-incident-contract.ts',
  'scripts/check-public-discovery-contract.ts',
  'scripts/check-public-nav-contract.ts',
  'scripts/check-command-palette-contract.ts',
  'scripts/check-dashboard-workspace-members-contract.ts',
  'scripts/check-dashboard-workspace-members-fixture.ts',
  'scripts/smoke/dashboard-workspace-members-browser.ts',
  'scripts/check-workspace-members-backend-facts-contract.ts',
  'scripts/check-model-latest-alias-contract.ts',
  'scripts/check-pricing-faq-contract.ts',
  'scripts/check-docs-agent-sdk-contract.ts',
  'scripts/check-docs-capability-index-contract.ts',
  'scripts/check-sdk-agent-runtime-contract.ts',
  'scripts/check-fusion-product-contract.ts',
  'scripts/check-fusion-openapi-contract.ts',
  'scripts/check-state-of-ai-contract.ts',
  'scripts/check-providers-daily-tokens-contract.ts',
  'scripts/check-provider-detail-endpoints-contract.ts',
  'scripts/check-provider-openapi-enums-contract.ts',
  'scripts/check-provider-routing-openapi-contract.ts',
  'scripts/check-app-detail-ranking-context-contract.ts',
  'scripts/check-models-openapi-parameters-contract.ts',
  'scripts/check-model-detail-openapi-contract.ts',
  'scripts/check-workspace-members-openapi-contract.ts',
  'scripts/check-openapi-management-offset-nullable-contract.ts',
  'scripts/check-chat-openapi-sampling-contract.ts',
  'scripts/check-chat-session-key-contract.ts',
  'scripts/check-chat-openapi-components-contract.ts',
  'scripts/check-web-search-openapi-contract.ts',
  'scripts/check-auth-key-code-workspace-contract.ts',
  'scripts/check-byok-openapi-contract.ts',
  'scripts/check-analytics-openapi-contract.ts',
  'scripts/check-audio-openapi-contract.ts',
  'scripts/check-responses-openapi-contract.ts',
  'scripts/check-images-openapi-contract.ts',
  'scripts/check-files-openapi-contract.ts',
  'scripts/check-benchmarks-openapi-contract.ts',
  'scripts/check-classifications-openapi-contract.ts',
  'scripts/check-app-rankings-openapi-contract.ts',
  'scripts/check-presets-openapi-contract.ts',
  'scripts/check-video-content-openapi-contract.ts',
  'scripts/check-generation-data-region-contract.ts',
  'scripts/check-playground-billing-recovery-contract.ts',
  'scripts/check-playground-provider-routing-preset-contract.ts',
  'scripts/check-first-call-recovery-contract.ts',
  'scripts/check-first-success-server-facts-fixture.ts',
  'scripts/smoke/playground-first-success-browser.ts',
  'scripts/check-chat-room-controls-contract.ts',
  'scripts/check-chat-session-zdr-contract.ts',
  'scripts/check-chat-first-request-layout-contract.ts',
  'scripts/check-chat-first-success-quality-contract.ts',
  'scripts/check-chat-first-response-proof-contract.ts',
  'scripts/check-chat-retry-closeout-contract.ts',
  'scripts/check-chat-request-lifecycle-contract.ts',
  'scripts/check-chat-streaming-response-contract.ts',
  'scripts/check-chat-usage-ledger-result-contract.ts',
  'scripts/check-dashboard-api-key-chat-handoff-contract.ts',
  'scripts/check-dashboard-api-key-chat-handoff-fixture.ts',
  'scripts/check-dashboard-provider-runtime-settings-contract.ts',
  'scripts/check-dashboard-settings-preferences-contract.ts',
  'scripts/check-chat-failure-recovery-contract.ts',
  'scripts/check-workspace-budgets-contract.ts',
  'scripts/check-workspace-control-plane-contract.ts',
  'scripts/check-onboarding-wizard-contract.ts',
 ] as const

export function checkSourceContracts(): void {
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const failures: string[] = []
  for (const script of SOURCE_CONTRACTS) {
    console.log(`\n> ${script}`)
    const result = spawnSync(process.execPath, ['--import', 'tsx', script], {
      cwd: root,
      stdio: 'inherit',
      timeout: 120_000,
    })
    if (result.error || result.status !== 0) failures.push(script)
  }
  if (failures.length) throw new Error(`Source contracts failed: ${failures.join(', ')}`)
  console.log(`Source contracts passed: ${SOURCE_CONTRACTS.length}/${SOURCE_CONTRACTS.length}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    checkSourceContracts()
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Source contracts failed')
    process.exitCode = 1
  }
}
