import { describe, expect, it } from 'vitest'

import { formatGatewayCliHelp, gatewayCliHelp } from './gateway-cli-help'

describe('gatewayCliHelp', () => {
  it('documents every current read-only command in stable order', () => {
    expect(gatewayCliHelp.commands.map(({ syntax }) => syntax)).toEqual([
      'doctor',
      'models [--limit 1..100] [--provider SLUG] [--input-modality TYPE]',
      'providers [--limit 1..100]',
      'apps [--limit 1..100] [--start-date YYYY-MM-DD --end-date YYYY-MM-DD]',
      'rankings [--limit 1..100] [--start-date YYYY-MM-DD --end-date YYYY-MM-DD]',
      'apps-daily [--limit 1..100] [--start-date YYYY-MM-DD --end-date YYYY-MM-DD]',
      'providers-daily [--limit 1..100] [--start-date YYYY-MM-DD --end-date YYYY-MM-DD]',
      'health',
      'readiness',
      'onboarding-state',
      'onboarding-readiness',
      'chat-capabilities',
      'chat-balance',
      'chat-settings [--workspace-id ID]',
      'routing-filter-reasons',
      'chat-server-tools',
      'provider-health',
      'provider-preflight',
      'zdr',
      'cache-analytics',
      'automation-runtime-manifest',
      'automation-runtime-blockers',
      'automation-remediation-plan',
      'automation-next-input',
      'automation-work-order',
      'auth-smoke-preflight',
      'chat-rooms-summary [--workspace-id ID]',
      'status',
      'incidents [--limit 1..100] [--offset 0..10000] [--provider SLUG] [--status active|resolved]',
      'model-count',
      'workspaces [--limit 1..100] [--offset 0..10000]',
      'workspace --workspace ID_OR_SLUG',
      'workspace-budgets --workspace ID_OR_SLUG',
      'workspace-members --workspace ID_OR_SLUG',
      'organization-members [--limit 1..100] [--offset 0..10000]',
      'byok [--limit 1..100] [--offset 0..10000] [--provider SLUG] [--workspace-id ID]',
      'provider-channels',
      'guardrails [--limit 1..100] [--offset 0..10000] [--workspace-id ID]',
      'guardrail --id UUID',
      'guardrail-key-assignments --id UUID',
      'guardrail-member-assignments --id UUID',
      'billing-status',
      'billing-production-preflight',
      'billing-guardrails',
      'billing-key-remediation-plan',
      'billing-settings',
      'billing-alerts',
      'billing-ledger',
      'billing-receipts',
      'billing-investigation',
      'observability-destinations',
      'observability-destination --id UUID',
      'observability-destination-toggle --id UUID --enabled true|false',
      'observability-destination-delete --id UUID --confirm UUID',
      'observability-deliveries --destination-id ID [--limit 1..100] [--offset 0..10000]',
      'observability-audit --workspace-id ID [--destination-id ID] [--action created|enabled|disabled|deleted] [--limit 1..100] [--offset N]',
      'presets [--limit 1..100] [--offset 0..100000] [--status active|disabled|archived] [--query TEXT]',
      'preset --slug SLUG',
      'preset-versions --slug SLUG [--limit 1..100] [--offset 0..100000]',
      'preset-version --slug SLUG --version POSITIVE_INTEGER',
      'credits',
      'activity [--limit 1..100] [--date YYYY-MM-DD]',
      'keys [--limit 1..100]',
      'key',
      'generation --id ID',
    ])
  })

  it('documents configuration, JSON output, and argument safety', () => {
    expect(gatewayCliHelp.environment.map(({ name }) => name)).toEqual([
      'AI_GATEWAY_BASE_URL',
      'AI_GATEWAY_API_KEY',
    ])
    expect(gatewayCliHelp.output).toContain('JSON')
    expect(gatewayCliHelp.security).toContain('never command arguments')
  })

  it('is deeply frozen', () => {
    expect(Object.isFrozen(gatewayCliHelp)).toBe(true)
    expect(Object.isFrozen(gatewayCliHelp.commands)).toBe(true)
    expect(Object.isFrozen(gatewayCliHelp.environment)).toBe(true)
    for (const entry of [
      ...gatewayCliHelp.commands,
      ...gatewayCliHelp.environment,
    ]) {
      expect(Object.isFrozen(entry)).toBe(true)
    }
  })
})

describe('formatGatewayCliHelp', () => {
  it('returns deterministic plain text', () => {
    const expected = `WheelRouter CLI

Usage:
  npm run gateway:cli -- <command> [options]

Read-only commands:
  doctor
    Validate local CLI configuration without making a request.
  models [--limit 1..100] [--provider SLUG] [--input-modality TYPE]
    List callable models with optional provider and input filters.
  providers [--limit 1..100]
    List provider catalog metadata without claiming runtime readiness.
  apps [--limit 1..100] [--start-date YYYY-MM-DD --end-date YYYY-MM-DD]
    List public app rankings with bounded attribution evidence.
  rankings [--limit 1..100] [--start-date YYYY-MM-DD --end-date YYYY-MM-DD]
    List bounded daily model token rankings.
  apps-daily [--limit 1..100] [--start-date YYYY-MM-DD --end-date YYYY-MM-DD]
    List bounded daily public app usage.
  providers-daily [--limit 1..100] [--start-date YYYY-MM-DD --end-date YYYY-MM-DD]
    List bounded daily provider health and usage totals.
  health
    Read public deployment liveness metadata.
  readiness
    Read deployment readiness and safe dependency status.
  onboarding-state
    Inspect safe authenticated onboarding progress without identity or key IDs.
  onboarding-readiness
    Inspect safe authenticated onboarding blockers and provider readiness.
  chat-capabilities
    Inspect certified Chat creation capability availability.
  chat-balance
    Inspect the authenticated Chat credit balance.
  chat-settings [--workspace-id ID]
    Inspect safe personal or Workspace Chat runtime settings.
  routing-filter-reasons
    Inspect the stable public routing exclusion reason catalog.
  chat-server-tools
    Inspect the fixed Chat server-tool capability catalog.
  provider-health
    Inspect authenticated 24-hour Provider health summaries.
  provider-preflight
    Inspect control-plane Provider production readiness without sending traffic.
  zdr
    Summarize authenticated zero-data-retention endpoint availability.
  cache-analytics
    Inspect aggregate response-cache usage and savings.
  automation-runtime-manifest
    Inspect the safe automation runtime manifest and next-input contract.
  automation-runtime-blockers
    Summarize current runtime blockers without ticket evidence.
  automation-remediation-plan
    Summarize the offline-safe runtime remediation plan.
  automation-next-input
    Inspect the safe structured input for the next automation run.
  automation-work-order
    Summarize the current automation work order and verification state.
  auth-smoke-preflight
    Check local invited-account smoke prerequisites without exposing credentials.
  chat-rooms-summary [--workspace-id ID]
    Inspect aggregate Chat room persistence state without conversation content.
  status
    Read the public gateway and provider status summary.
  incidents [--limit 1..100] [--offset 0..10000] [--provider SLUG] [--status active|resolved]
    List operator-visible provider incident history.
  model-count
    Read callable and total model catalog counts.
  workspaces [--limit 1..100] [--offset 0..10000]
    List safe Workspace metadata available to a management key.
  workspace --workspace ID_OR_SLUG
    Inspect safe configuration metadata for one Workspace.
  workspace-budgets --workspace ID_OR_SLUG
    List safe budget limits for one Workspace.
  workspace-members --workspace ID_OR_SLUG
    Summarize Workspace members by current role without identities.
  organization-members [--limit 1..100] [--offset 0..10000]
    Summarize organization roles without member identities.
  byok [--limit 1..100] [--offset 0..10000] [--provider SLUG] [--workspace-id ID]
    List safe BYOK routing state without credential identity or material.
  provider-channels
    List safe Provider Channel operational state.
  guardrails [--limit 1..100] [--offset 0..10000] [--workspace-id ID]
    List bounded Guardrail summaries without policy internals.
  guardrail --id UUID
    Inspect one Guardrail without exposing policy internals.
  guardrail-key-assignments --id UUID
    Count API-key assignments without exposing key identity.
  guardrail-member-assignments --id UUID
    Count member assignments without exposing member identity.
  billing-status
    Inspect safe paid-usage and payment-method readiness.
  billing-production-preflight
    Validate billing activation gates offline; disabled is safe but not ready.
  billing-guardrails
    Inspect aggregate API-key and paid-usage guardrail readiness.
  billing-key-remediation-plan
    Inspect aggregate dry-run API-key remediation readiness.
  billing-settings
    Inspect read-only low-balance and Auto Top-Up controls.
  billing-alerts
    List the first bounded warning follow-up queue.
  billing-ledger
    List a bounded first page of safe wallet ledger evidence.
  billing-receipts
    List bounded receipt reconciliation state without payment identifiers.
  billing-investigation
    Inspect a bounded warning follow-up billing summary.
  observability-destinations
    List safe Observability destination operational state.
  observability-destination --id UUID
    Inspect one destination without returning its configuration.
  observability-destination-toggle --id UUID --enabled true|false
    Enable or disable one Observability destination.
  observability-destination-delete --id UUID --confirm UUID
    Soft-delete one destination after exact identity confirmation.
  observability-deliveries --destination-id ID [--limit 1..100] [--offset 0..10000]
    List bounded safe delivery outcomes for one destination.
  observability-audit --workspace-id ID [--destination-id ID] [--action created|enabled|disabled|deleted] [--limit 1..100] [--offset N]
    List bounded destination lifecycle audit events.
  presets [--limit 1..100] [--offset 0..100000] [--status active|disabled|archived] [--query TEXT]
    List bounded safe Preset metadata.
  preset --slug SLUG
    Inspect safe metadata for one Preset.
  preset-versions --slug SLUG [--limit 1..100] [--offset 0..100000]
    List bounded version metadata without prompt or config content.
  preset-version --slug SLUG --version POSITIVE_INTEGER
    Inspect one Preset version without prompt or config content.
  credits
    Show the authenticated credit summary.
  activity [--limit 1..100] [--date YYYY-MM-DD]
    List bounded usage activity for the authenticated key.
  keys [--limit 1..100]
    List managed API key metadata.
  key
    Inspect safe limits and status for the authenticated key.
  generation --id ID
    Show safe generation metadata.

Environment:
  AI_GATEWAY_BASE_URL
    Gateway API base URL.
  AI_GATEWAY_API_KEY
    Gateway API key used for authentication.

Output:
  Commands write JSON to standard output.

Security:
  Pass secrets through environment variables, never command arguments.`

    expect(formatGatewayCliHelp()).toBe(expected)
    expect(formatGatewayCliHelp()).toBe(expected)
  })

  it('does not include secret-looking command-line options', () => {
    const output = formatGatewayCliHelp()

    expect(output).not.toMatch(/--(?:api-?key|token|secret|password)\b/i)
    expect(output).not.toContain('sk-')
  })
})
