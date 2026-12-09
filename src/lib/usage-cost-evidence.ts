// Spending controls may block on incomplete evidence, but their read models
// must not present that precaution as a known charge or a known zero balance.
export function projectUsageCostEvidence(
  knownCostMicroUsd: number,
  unknownCostRequests: number,
  budgetMicroUsd: number | null,
) {
  const costMicroUsd = unknownCostRequests > 0 ? null : knownCostMicroUsd
  return {
    knownCostMicroUsd,
    costMicroUsd,
    unknownCostRequests,
    remainingMicroUsd:
      costMicroUsd === null || budgetMicroUsd === null || budgetMicroUsd <= 0
        ? null
        : Math.max(0, budgetMicroUsd - costMicroUsd),
  }
}
