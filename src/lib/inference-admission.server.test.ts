import { describe, expect, it, vi } from 'vitest'
import {
  assertInferenceAdmission,
  createInferenceAdmissionErrorResponse,
  InferenceAdmissionLimitError,
  type AdmissionKey,
} from './inference-admission.server'

const key: AdmissionKey = {
  id: 'key', workspaceId: null, allowedModels: null, requestsPerMinute: 60,
  monthlyBudgetMicroUsd: 1_000_000, budgetResetInterval: 'monthly',
  includeByokUsageInLimits: false,
}

async function admit(input: { cost: string; unknown: number; estimate: number | null; workspace?: boolean }) {
  const execute = vi.fn().mockResolvedValueOnce({ rows: [{ count: 0, oldest: null }] })
  if (input.workspace) execute.mockResolvedValueOnce({ rows: [{ lifetime_budget_micro_usd: 1_000_000 }] })
  execute.mockResolvedValueOnce({ rows: [{ cost: input.cost, unknown: input.unknown }] })
  // The transaction boundary under test uses only execute; no database is opened.
  const tx = { execute } as unknown as Parameters<typeof assertInferenceAdmission>[0]
  try {
    await assertInferenceAdmission(tx, {
      key: input.workspace ? { ...key, workspaceId: 'workspace', monthlyBudgetMicroUsd: null } : key,
      admissionId: 'request', estimatedCostMicroUsd: input.estimate,
      isByok: false, now: new Date('2026-10-25T00:00:00Z'),
    })
    return null
  } catch (error) {
    if (!(error instanceof InferenceAdmissionLimitError)) throw error
    return createInferenceAdmissionErrorResponse(error)
  }
}

describe('inference admission billing explanations', () => {
  it.each([false, true])('explains pending cost without suggesting a budget increase (workspace=%s)', async workspace => {
    const response = await admit({ cost: '76', unknown: 1, estimate: 10, workspace })
    expect(response?.status).toBe(402)
    const body = await response!.json()
    expect(body.error.code).toBe(workspace ? 'workspace_budget_exceeded' : 'key_monthly_budget_exceeded')
    expect(body.error.type).toBe('billing_error')
    expect(body.error.message).toContain('pending reconciliation')
    expect(body.error.message).toContain('cost is verified')
  })

  it('explains that an unavailable estimate cannot authorize spending', async () => {
    const response = await admit({ cost: '0', unknown: 0, estimate: null })
    expect(response?.status).toBe(402)
    expect((await response!.json()).error.message).toContain('cost estimate is unavailable')
  })

  it('preserves the ordinary budget rejection when known spending exceeds the limit', async () => {
    const response = await admit({ cost: '999999', unknown: 0, estimate: 2 })
    expect(response?.status).toBe(402)
    expect((await response!.json()).error.message).toBe('Inference request exceeds the configured request or spending limit.')
  })

  it('admits a fully known request within the budget', async () => {
    expect(await admit({ cost: '76', unknown: 0, estimate: 10 })).toBeNull()
  })
})
