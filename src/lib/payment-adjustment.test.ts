import { describe, expect, it } from 'vitest'
import {
  calculateAdjustmentCreditMicroUsd,
  planManagedDebit,
  planManagedDisputeReversal,
} from './payment-adjustment'

describe('managed financial adjustment planning', () => {
  it('scales partial Stripe money to the immutable credit order', () => {
    expect(calculateAdjustmentCreditMicroUsd({
      adjustmentAmountCents: 250,
      orderChargeAmountCents: 1_000,
      orderCreditMicroUsd: 8_000_000,
    })).toBe(2_000_000)
  })

  it('uses integer rounding without floating point drift', () => {
    expect(calculateAdjustmentCreditMicroUsd({
      adjustmentAmountCents: 1,
      orderChargeAmountCents: 3,
      orderCreditMicroUsd: 1_000_000,
    })).toBe(333_333)
  })

  it('rejects an adjustment larger than its order', () => {
    expect(() => calculateAdjustmentCreditMicroUsd({
      adjustmentAmountCents: 501,
      orderChargeAmountCents: 500,
      orderCreditMicroUsd: 5_000_000,
    })).toThrow('adjustment_exceeds_order_charge')
  })

  it('collects available balance and retains the remainder as debt', () => {
    expect(planManagedDebit({
      alreadyAppliedMicroUsd: 0,
      availableBalanceMicroUsd: 1_250_000,
      requestedMicroUsd: 5_000_000,
    })).toEqual({
      applyMicroUsd: 1_250_000,
      appliedAfterMicroUsd: 1_250_000,
      outstandingDebtAfterMicroUsd: 3_750_000,
      status: 'debt',
    })
  })

  it('continues a debt from its durable applied cursor', () => {
    expect(planManagedDebit({
      alreadyAppliedMicroUsd: 1_250_000,
      availableBalanceMicroUsd: 4_000_000,
      requestedMicroUsd: 5_000_000,
    })).toEqual({
      applyMicroUsd: 3_750_000,
      appliedAfterMicroUsd: 5_000_000,
      outstandingDebtAfterMicroUsd: 0,
      status: 'applied',
    })
  })

  it('restores only the amount actually debited when a dispute is won', () => {
    expect(planManagedDisputeReversal({
      appliedMicroUsd: 1_250_000,
      alreadyReversedMicroUsd: 0,
    })).toBe(1_250_000)
  })
})
