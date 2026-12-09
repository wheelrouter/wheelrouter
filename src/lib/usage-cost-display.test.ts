import { describe, expect, it } from 'vitest'
import { formatUsageCost, formatKnownCostSubtotal } from './usage-cost-display'

const translate = (key: string) => ({
  'activity.costUnknown': 'Unknown',
  'activity.knownCostSubtotal': '{cost} known subtotal; {count} requests have unknown cost',
}[key] ?? key)
const money = (value: number) => `$${(value / 1_000_000).toFixed(2)}`

describe('usage cost display', () => {
  it('distinguishes unknown cost from established zero cost', () => {
    expect(formatUsageCost(null, money, translate)).toBe('Unknown')
    expect(formatUsageCost(0, money, translate)).toBe('$0.00')
  })
  it('qualifies an empty known subtotal when all request costs are unknown', () => {
    expect(formatKnownCostSubtotal(0, 2, money, translate)).toBe('$0.00 known subtotal; 2 requests have unknown cost')
    expect(formatKnownCostSubtotal(5000, 0, money, translate)).toBe('$0.01')
  })
})
