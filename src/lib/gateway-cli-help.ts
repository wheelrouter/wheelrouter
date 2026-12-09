export type GatewayCliHelp = Readonly<{
  usage: string
  commands: readonly Readonly<{
    syntax: string
    description: string
  }>[]
  environment: readonly Readonly<{
    name: 'AI_GATEWAY_BASE_URL' | 'AI_GATEWAY_API_KEY'
    description: string
  }>[]
  output: string
  security: string
}>

export const gatewayCliHelp: GatewayCliHelp = Object.freeze({
  usage: 'npm run gateway:cli -- <command> [options]',
  commands: Object.freeze([
    Object.freeze({
      syntax: 'doctor',
      description: 'Validate local CLI configuration without making a request.',
    }),
    Object.freeze({
      syntax: 'models [--limit 1..100] [--provider SLUG] [--input-modality TYPE]',
      description: 'List callable models with optional provider and input filters.',
    }),
    Object.freeze({
      syntax: 'providers [--limit 1..100]',
      description: 'List provider catalog metadata without claiming runtime readiness.',
    }),
    Object.freeze({
      syntax: 'apps [--limit 1..100] [--start-date YYYY-MM-DD --end-date YYYY-MM-DD]',
      description: 'List public app rankings with bounded attribution evidence.',
    }),
    Object.freeze({
      syntax: 'rankings [--limit 1..100] [--start-date YYYY-MM-DD --end-date YYYY-MM-DD]',
      description: 'List bounded daily model token rankings.',
    }),
    Object.freeze({
      syntax: 'apps-daily [--limit 1..100] [--start-date YYYY-MM-DD --end-date YYYY-MM-DD]',
      description: 'List bounded daily public app usage.',
    }),
    Object.freeze({
      syntax: 'providers-daily [--limit 1..100] [--start-date YYYY-MM-DD --end-date YYYY-MM-DD]',
      description: 'List bounded daily provider health and usage totals.',
    }),
    Object.freeze({
      syntax: 'health',
      description: 'Read public deployment liveness metadata.',
    }),
    Object.freeze({
      syntax: 'readiness',
      description: 'Read deployment readiness and safe dependency status.',
    }),
    Object.freeze({
      syntax: 'onboarding-state',
      description: 'Inspect safe authenticated onboarding progress without identity or key IDs.',
    }),
    Object.freeze({
      syntax: 'onboarding-readiness',
      description: 'Inspect safe authenticated onboarding blockers and provider readiness.',
    }),
    Object.freeze({
      syntax: 'chat-capabilities',
      description: 'Inspect certified Chat creation capability availability.',
    }),
    Object.freeze({
      syntax: 'chat-balance',
      description: 'Inspect the authenticated Chat credit balance.',
    }),
    Object.freeze({
      syntax: 'chat-settings [--workspace-id ID]',
      description: 'Inspect safe personal or Workspace Chat runtime settings.',
    }),
    Object.freeze({
      syntax: 'routing-filter-reasons',
      description: 'Inspect the stable public routing exclusion reason catalog.',
    }),
    Object.freeze({
      syntax: 'chat-server-tools',
      description: 'Inspect the fixed Chat server-tool capability catalog.',
    }),
    Object.freeze({
      syntax: 'provider-health',
      description: 'Inspect authenticated 24-hour Provider health summaries.',
    }),
    Object.freeze({
      syntax: 'provider-preflight',
      description: 'Inspect control-plane Provider production readiness without sending traffic.',
    }),
    Object.freeze({
      syntax: 'zdr',
      description: 'Summarize authenticated zero-data-retention endpoint availability.',
    }),
    Object.freeze({
      syntax: 'cache-analytics',
      description: 'Inspect aggregate response-cache usage and savings.',
    }),
    Object.freeze({
      syntax: 'automation-runtime-manifest',
      description: 'Inspect the safe automation runtime manifest and next-input contract.',
    }),
    Object.freeze({
      syntax: 'automation-runtime-blockers',
      description: 'Summarize current runtime blockers without ticket evidence.',
    }),
    Object.freeze({
      syntax: 'automation-remediation-plan',
      description: 'Summarize the offline-safe runtime remediation plan.',
    }),
    Object.freeze({
      syntax: 'automation-next-input',
      description: 'Inspect the safe structured input for the next automation run.',
    }),
    Object.freeze({
      syntax: 'automation-work-order',
      description: 'Summarize the current automation work order and verification state.',
    }),
    Object.freeze({
      syntax: 'auth-smoke-preflight',
      description: 'Check local invited-account smoke prerequisites without exposing credentials.',
    }),
    Object.freeze({
      syntax: 'chat-rooms-summary [--workspace-id ID]',
      description: 'Inspect aggregate Chat room persistence state without conversation content.',
    }),
    Object.freeze({
      syntax: 'status',
      description: 'Read the public gateway and provider status summary.',
    }),
    Object.freeze({
      syntax: 'incidents [--limit 1..100] [--offset 0..10000] [--provider SLUG] [--status active|resolved]',
      description: 'List operator-visible provider incident history.',
    }),
    Object.freeze({
      syntax: 'model-count',
      description: 'Read callable and total model catalog counts.',
    }),
    Object.freeze({
      syntax: 'workspaces [--limit 1..100] [--offset 0..10000]',
      description: 'List safe Workspace metadata available to a management key.',
    }),
    Object.freeze({
      syntax: 'workspace --workspace ID_OR_SLUG',
      description: 'Inspect safe configuration metadata for one Workspace.',
    }),
    Object.freeze({
      syntax: 'workspace-budgets --workspace ID_OR_SLUG',
      description: 'List safe budget limits for one Workspace.',
    }),
    Object.freeze({
      syntax: 'workspace-members --workspace ID_OR_SLUG',
      description: 'Summarize Workspace members by current role without identities.',
    }),
    Object.freeze({
      syntax: 'organization-members [--limit 1..100] [--offset 0..10000]',
      description: 'Summarize organization roles without member identities.',
    }),
    Object.freeze({
      syntax: 'byok [--limit 1..100] [--offset 0..10000] [--provider SLUG] [--workspace-id ID]',
      description: 'List safe BYOK routing state without credential identity or material.',
    }),
    Object.freeze({
      syntax: 'provider-channels',
      description: 'List safe Provider Channel operational state.',
    }),
    Object.freeze({
      syntax: 'guardrails [--limit 1..100] [--offset 0..10000] [--workspace-id ID]',
      description: 'List bounded Guardrail summaries without policy internals.',
    }),
    Object.freeze({
      syntax: 'guardrail --id UUID',
      description: 'Inspect one Guardrail without exposing policy internals.',
    }),
    Object.freeze({
      syntax: 'guardrail-key-assignments --id UUID',
      description: 'Count API-key assignments without exposing key identity.',
    }),
    Object.freeze({
      syntax: 'guardrail-member-assignments --id UUID',
      description: 'Count member assignments without exposing member identity.',
    }),
    Object.freeze({
      syntax: 'billing-status',
      description: 'Inspect safe paid-usage and payment-method readiness.',
    }),
    Object.freeze({
      syntax: 'billing-production-preflight',
      description: 'Validate billing activation gates offline; disabled is safe but not ready.',
    }),
    Object.freeze({
      syntax: 'billing-guardrails',
      description: 'Inspect aggregate API-key and paid-usage guardrail readiness.',
    }),
    Object.freeze({
      syntax: 'billing-key-remediation-plan',
      description: 'Inspect aggregate dry-run API-key remediation readiness.',
    }),
    Object.freeze({
      syntax: 'billing-settings',
      description: 'Inspect read-only low-balance and Auto Top-Up controls.',
    }),
    Object.freeze({
      syntax: 'billing-alerts',
      description: 'List the first bounded warning follow-up queue.',
    }),
    Object.freeze({
      syntax: 'billing-ledger',
      description: 'List a bounded first page of safe wallet ledger evidence.',
    }),
    Object.freeze({
      syntax: 'billing-receipts',
      description: 'List bounded receipt reconciliation state without payment identifiers.',
    }),
    Object.freeze({
      syntax: 'billing-investigation',
      description: 'Inspect a bounded warning follow-up billing summary.',
    }),
    Object.freeze({
      syntax: 'observability-destinations',
      description: 'List safe Observability destination operational state.',
    }),
    Object.freeze({
      syntax: 'observability-destination --id UUID',
      description: 'Inspect one destination without returning its configuration.',
    }),
    Object.freeze({
      syntax: 'observability-destination-toggle --id UUID --enabled true|false',
      description: 'Enable or disable one Observability destination.',
    }),
    Object.freeze({
      syntax: 'observability-destination-delete --id UUID --confirm UUID',
      description: 'Soft-delete one destination after exact identity confirmation.',
    }),
    Object.freeze({
      syntax: 'observability-deliveries --destination-id ID [--limit 1..100] [--offset 0..10000]',
      description: 'List bounded safe delivery outcomes for one destination.',
    }),
    Object.freeze({
      syntax: 'observability-audit --workspace-id ID [--destination-id ID] [--action created|enabled|disabled|deleted] [--limit 1..100] [--offset N]',
      description: 'List bounded destination lifecycle audit events.',
    }),
    Object.freeze({
      syntax: 'presets [--limit 1..100] [--offset 0..100000] [--status active|disabled|archived] [--query TEXT]',
      description: 'List bounded safe Preset metadata.',
    }),
    Object.freeze({
      syntax: 'preset --slug SLUG',
      description: 'Inspect safe metadata for one Preset.',
    }),
    Object.freeze({
      syntax: 'preset-versions --slug SLUG [--limit 1..100] [--offset 0..100000]',
      description: 'List bounded version metadata without prompt or config content.',
    }),
    Object.freeze({
      syntax: 'preset-version --slug SLUG --version POSITIVE_INTEGER',
      description: 'Inspect one Preset version without prompt or config content.',
    }),
    Object.freeze({
      syntax: 'credits',
      description: 'Show the authenticated credit summary.',
    }),
    Object.freeze({
      syntax: 'activity [--limit 1..100] [--date YYYY-MM-DD]',
      description: 'List bounded usage activity for the authenticated key.',
    }),
    Object.freeze({
      syntax: 'keys [--limit 1..100]',
      description: 'List managed API key metadata.',
    }),
    Object.freeze({
      syntax: 'key',
      description: 'Inspect safe limits and status for the authenticated key.',
    }),
    Object.freeze({
      syntax: 'generation --id ID',
      description: 'Show safe generation metadata.',
    }),
  ]),
  environment: Object.freeze([
    Object.freeze({
      name: 'AI_GATEWAY_BASE_URL',
      description: 'Gateway API base URL.',
    }),
    Object.freeze({
      name: 'AI_GATEWAY_API_KEY',
      description: 'Gateway API key used for authentication.',
    }),
  ]),
  output: 'Commands write JSON to standard output.',
  security: 'Pass secrets through environment variables, never command arguments.',
})

export function formatGatewayCliHelp(help: GatewayCliHelp = gatewayCliHelp) {
  const commandLines = help.commands.map(
    ({ syntax, description }) => `  ${syntax}\n    ${description}`,
  )
  const environmentLines = help.environment.map(
    ({ name, description }) => `  ${name}\n    ${description}`,
  )

  return [
    'WheelRouter CLI',
    '',
    'Usage:',
    `  ${help.usage}`,
    '',
    'Read-only commands:',
    ...commandLines,
    '',
    'Environment:',
    ...environmentLines,
    '',
    'Output:',
    `  ${help.output}`,
    '',
    'Security:',
    `  ${help.security}`,
  ].join('\n')
}
