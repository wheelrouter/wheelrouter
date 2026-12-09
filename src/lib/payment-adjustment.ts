export type ManagedDebitPlan = {
  applyMicroUsd: number
  appliedAfterMicroUsd: number
  outstandingDebtAfterMicroUsd: number
  status: 'applied' | 'debt'
}

function requireMoney(value: number, name: string, allowZero = false) {
  if (!Number.isSafeInteger(value) || value < 0 || (!allowZero && value === 0)) {
    throw new Error(`invalid_${name}`)
  }
}

/** Convert a Stripe refund/dispute amount into the credits sold by the order.
 * This stays correct when commercial fees later make paid cents differ from
 * delivered credit micro-USD. BigInt avoids floating-point money drift. */
export function calculateAdjustmentCreditMicroUsd(input: {
  adjustmentAmountCents: number
  orderChargeAmountCents: number
  orderCreditMicroUsd: number
}) {
  requireMoney(input.adjustmentAmountCents, 'adjustment_amount')
  requireMoney(input.orderChargeAmountCents, 'order_charge_amount')
  requireMoney(input.orderCreditMicroUsd, 'order_credit_amount')
  if (input.adjustmentAmountCents > input.orderChargeAmountCents) {
    throw new Error('adjustment_exceeds_order_charge')
  }
  const numerator = BigInt(input.orderCreditMicroUsd) * BigInt(input.adjustmentAmountCents)
  const denominator = BigInt(input.orderChargeAmountCents)
  const result = Number((numerator + denominator / 2n) / denominator)
  requireMoney(result, 'adjustment_credit_amount')
  return result
}

/** Native refuses negative balances. Apply the currently collectible amount
 * and retain the rest as debt. A later recovery run uses alreadyApplied as its
 * cursor, so the same native adjustment is never intentionally repeated. */
export function planManagedDebit(input: {
  alreadyAppliedMicroUsd: number
  availableBalanceMicroUsd: number
  requestedMicroUsd: number
}): ManagedDebitPlan {
  requireMoney(input.requestedMicroUsd, 'requested_debit')
  requireMoney(input.alreadyAppliedMicroUsd, 'already_applied', true)
  requireMoney(input.availableBalanceMicroUsd, 'available_balance', true)
  if (input.alreadyAppliedMicroUsd > input.requestedMicroUsd) {
    throw new Error('applied_debit_exceeds_request')
  }
  const remaining = input.requestedMicroUsd - input.alreadyAppliedMicroUsd
  const applyMicroUsd = Math.min(remaining, input.availableBalanceMicroUsd)
  const appliedAfterMicroUsd = input.alreadyAppliedMicroUsd + applyMicroUsd
  const outstandingDebtAfterMicroUsd = input.requestedMicroUsd - appliedAfterMicroUsd
  return {
    applyMicroUsd,
    appliedAfterMicroUsd,
    outstandingDebtAfterMicroUsd,
    status: outstandingDebtAfterMicroUsd === 0 ? 'applied' : 'debt',
  }
}

/** A won dispute restores only credits actually removed. Uncollected debt is
 * cancelled rather than converted into free balance. */
export function planManagedDisputeReversal(input: {
  appliedMicroUsd: number
  alreadyReversedMicroUsd: number
}) {
  requireMoney(input.appliedMicroUsd, 'applied_debit', true)
  requireMoney(input.alreadyReversedMicroUsd, 'already_reversed', true)
  if (input.alreadyReversedMicroUsd > input.appliedMicroUsd) {
    throw new Error('reversal_exceeds_applied_debit')
  }
  return input.appliedMicroUsd - input.alreadyReversedMicroUsd
}
