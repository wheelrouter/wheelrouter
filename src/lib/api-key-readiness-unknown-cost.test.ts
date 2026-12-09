import { expect, it } from 'vitest'
import { buildApiKeysReadinessResponse } from '../routes/api/keys'

it('preserves unknown cost in key readiness and its limit summary', () => {
  const result = buildApiKeysReadinessResponse({
    activeKeyCount: 1, workspaceCount: 1,
    defaultWorkspace: { id: 'workspace', name: 'Workspace', slug: 'workspace' },
    keys: [{
      id: 'key', hash: 'hash', name: 'Key', keyLast4: 'test', keyPrefix: 'sk',
      workspaceId: 'workspace', canManageKeys: false, disabledAt: null, expiresAt: null,
      budgetExhausted: true, budgetRemainingMicroUsd: 0, budgetUsedMicroUsd: null,
      budgetKnownUsedMicroUsd: 5, unknownCostRequests: 1, monthlyBudgetMicroUsd: 100,
    }],
  })
  expect(result.keys[0]).toMatchObject({ budget_used_micro_usd: null, budget_known_used_micro_usd: 5, unknown_cost_requests: 1 })
  expect(result.key_limit_summary).toMatchObject({ total_budget_used_micro_usd: null, total_budget_remaining_micro_usd: null, total_budget_known_used_micro_usd: 5, unknown_cost_requests: 1 })
  expect(result.key_limit_support.risk_codes).toContain('unknown_cost')
})
