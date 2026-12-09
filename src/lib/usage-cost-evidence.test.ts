import { describe, expect, it } from 'vitest'
import { projectUsageCostEvidence } from './usage-cost-evidence'

describe('usage cost evidence projection', () => {
  it('preserves incomplete totals and remaining budget as unknown', () => {
    expect(projectUsageCostEvidence(100, 2, 1000)).toEqual({
      knownCostMicroUsd: 100, costMicroUsd: null, unknownCostRequests: 2,
      remainingMicroUsd: null,
    })
    expect(projectUsageCostEvidence(0, 1, 1000).costMicroUsd).toBeNull()
  })
  it('keeps established zero and full remaining budget for no unknown requests', () => {
    expect(projectUsageCostEvidence(0, 0, 1000)).toEqual({
      knownCostMicroUsd: 0, costMicroUsd: 0, unknownCostRequests: 0,
      remainingMicroUsd: 1000,
    })
    expect(projectUsageCostEvidence(1500, 0, 1000).remainingMicroUsd).toBe(0)
    expect(projectUsageCostEvidence(0, 0, null).remainingMicroUsd).toBeNull()
  })
})
