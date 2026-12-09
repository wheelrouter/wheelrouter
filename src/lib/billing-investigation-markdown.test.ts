import { describe, expect, it } from 'vitest'
import { serializeBillingInvestigationMarkdown } from '../routes/api/billing/investigation'

describe('billing investigation unknown cost evidence', () => {
  it('does not convert explicit unknown cost or burn into zero', () => {
    const markdown = serializeBillingInvestigationMarkdown({ summary: {
      usage_30d: { requests: 2, tokens: 12, cost_micro_usd: null, daily_burn_micro_usd: null, unknown_cost_requests: 1 },
    } })
    expect(markdown).toContain('cost_micro_usd: unknown')
    expect(markdown).toContain('daily_burn_micro_usd: unknown')
    expect(markdown).toContain('unknown_cost_requests: 1')
  })
  it('preserves established zero cost and burn', () => {
    const markdown = serializeBillingInvestigationMarkdown({ summary: {
      usage_30d: { cost_micro_usd: 0, daily_burn_micro_usd: 0 },
    } })
    expect(markdown).toContain('cost_micro_usd: 0')
    expect(markdown).toContain('daily_burn_micro_usd: 0')
  })
})
