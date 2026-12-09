import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const expectedHelp = {
  object: 'gateway_cli_help',
  commands: ['doctor', 'models', 'providers', 'apps', 'rankings', 'apps-daily', 'providers-daily', 'health', 'readiness', 'onboarding-state', 'onboarding-readiness', 'chat-capabilities', 'chat-balance', 'chat-settings', 'routing-filter-reasons', 'chat-server-tools', 'provider-health', 'provider-preflight', 'zdr', 'cache-analytics', 'automation-runtime-manifest', 'automation-runtime-blockers', 'automation-remediation-plan', 'automation-next-input', 'automation-work-order', 'auth-smoke-preflight', 'chat-rooms-summary', 'status', 'incidents', 'model-count', 'workspaces', 'workspace', 'workspace-budgets', 'workspace-members', 'organization-members', 'byok', 'provider-channels', 'guardrails', 'guardrail', 'guardrail-key-assignments', 'guardrail-member-assignments', 'billing-status', 'billing-production-preflight', 'billing-guardrails', 'billing-key-remediation-plan', 'billing-settings', 'billing-alerts', 'billing-ledger', 'billing-receipts', 'billing-investigation', 'observability-destinations', 'observability-destination', 'observability-destination-toggle', 'observability-destination-delete', 'observability-deliveries', 'observability-audit', 'presets', 'preset', 'preset-versions', 'preset-version', 'credits', 'activity', 'keys', 'key', 'generation'],
}

describe('gateway CLI help command', () => {
  it.each([{ args: [] }, { args: ['help'] }, { args: ['--help'] }])(
    'returns help for $args without credentials or a request',
    async ({ args }) => {
      const fetchImpl = vi.fn() as unknown as typeof fetch

      const result = await runGatewayCli({
        args,
        environment: {},
        fetchImpl,
      })

      expect(result).toEqual({ exitCode: 0, output: expectedHelp })
      expect(fetchImpl).not.toHaveBeenCalled()
    },
  )

  it.each([
    { args: ['unknown-command-with-private-value'] },
    { args: ['help', 'private-extra-argument'] },
    { args: ['--help', 'private-extra-argument'] },
  ])('rejects unknown arguments without reflecting them or secrets: $args', async ({ args }) => {
    const secret = 'private-help-cli-key-never-print'
    const fetchImpl = vi.fn() as unknown as typeof fetch

    const result = await runGatewayCli({
      args,
      environment: {
        AI_GATEWAY_API_KEY: secret,
        AI_GATEWAY_BASE_URL: 'https://private-help-host.example/v1',
      },
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_arguments' } },
    })
    expect(fetchImpl).not.toHaveBeenCalled()

    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain(secret)
    expect(serialized).not.toContain('private-help-host.example')
    for (const argument of args) expect(serialized).not.toContain(argument)
  })
})
