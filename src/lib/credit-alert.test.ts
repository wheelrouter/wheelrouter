import { describe, expect, it } from 'vitest'

import {
  AUTO_TOP_UP_COOLDOWN_MS,
  computeLowBalanceAlert,
  decideAutoTopUp,
  isWithinAutoTopUpCooldown,
  nextAutoTopUpCooldownUntil,
  type AutoTopUpWalletState,
} from '#/lib/credit-alert'

const READY_WALLET: AutoTopUpWalletState = {
  autoTopUpAmountMicroUsd: 10_000_000,
  autoTopUpEnabled: true,
  balanceMicroUsd: 500_000,
  lowBalanceAlertMicroUsd: 1_000_000,
}

describe('computeLowBalanceAlert', () => {
  it('flags a low balance at or below the threshold', () => {
    const atThreshold = computeLowBalanceAlert({
      balanceMicroUsd: 1_000_000,
      lowBalanceAlertMicroUsd: 1_000_000,
    })

    expect(atThreshold.isLowBalance).toBe(true)
    expect(atThreshold.severity).toBe('warning')
    expect(atThreshold.topUpRequiredToThresholdMicroUsd).toBe(0)

    const below = computeLowBalanceAlert({
      balanceMicroUsd: 250_000,
      lowBalanceAlertMicroUsd: 1_000_000,
    })

    expect(below.isLowBalance).toBe(true)
    expect(below.topUpRequiredToThresholdMicroUsd).toBe(750_000)
  })

  it('reports ok above the threshold and never negative top-up needed', () => {
    const alert = computeLowBalanceAlert({
      balanceMicroUsd: 5_000_000,
      lowBalanceAlertMicroUsd: 1_000_000,
    })

    expect(alert.isLowBalance).toBe(false)
    expect(alert.severity).toBe('ok')
    expect(alert.topUpRequiredToThresholdMicroUsd).toBe(0)
  })
})

describe('decideAutoTopUp', () => {
  it('proceeds with the configured amount when everything is ready', () => {
    const decision = decideAutoTopUp({
      cooldownUntil: null,
      paymentMethodConfigured: true,
      stripeConfigured: true,
      wallet: READY_WALLET,
    })

    expect(decision).toEqual({ amountMicroUsd: 10_000_000, proceed: true })
  })

  it('never charges when Stripe is not configured, regardless of balance', () => {
    const decision = decideAutoTopUp({
      cooldownUntil: null,
      paymentMethodConfigured: true,
      stripeConfigured: false,
      wallet: READY_WALLET,
    })

    expect(decision).toEqual({
      proceed: false,
      reason: 'stripe_not_configured',
    })
  })

  it('skips when the balance is above the threshold', () => {
    const decision = decideAutoTopUp({
      cooldownUntil: null,
      paymentMethodConfigured: true,
      stripeConfigured: true,
      wallet: { ...READY_WALLET, balanceMicroUsd: 9_000_000 },
    })

    expect(decision).toEqual({
      proceed: false,
      reason: 'balance_above_threshold',
    })
  })

  it('skips when auto-top-up is disabled or the amount is zero', () => {
    expect(
      decideAutoTopUp({
        cooldownUntil: null,
        paymentMethodConfigured: true,
        stripeConfigured: true,
        wallet: { ...READY_WALLET, autoTopUpEnabled: false },
      }),
    ).toEqual({ proceed: false, reason: 'auto_top_up_disabled' })

    expect(
      decideAutoTopUp({
        cooldownUntil: null,
        paymentMethodConfigured: true,
        stripeConfigured: true,
        wallet: { ...READY_WALLET, autoTopUpAmountMicroUsd: 0 },
      }),
    ).toEqual({ proceed: false, reason: 'auto_top_up_disabled' })
  })

  it('skips when no off-session payment method is configured', () => {
    const decision = decideAutoTopUp({
      cooldownUntil: null,
      paymentMethodConfigured: false,
      stripeConfigured: true,
      wallet: READY_WALLET,
    })

    expect(decision).toEqual({
      proceed: false,
      reason: 'missing_payment_method',
    })
  })

  it('skips while inside the cooldown window and proceeds once it lapses', () => {
    const now = new Date('2026-06-25T00:00:00.000Z')
    const future = new Date(now.getTime() + 60_000)
    const past = new Date(now.getTime() - 60_000)

    expect(
      decideAutoTopUp({
        cooldownUntil: future,
        now,
        paymentMethodConfigured: true,
        stripeConfigured: true,
        wallet: READY_WALLET,
      }),
    ).toEqual({ proceed: false, reason: 'already_topped_up_recently' })

    expect(
      decideAutoTopUp({
        cooldownUntil: past,
        now,
        paymentMethodConfigured: true,
        stripeConfigured: true,
        wallet: READY_WALLET,
      }),
    ).toEqual({ amountMicroUsd: 10_000_000, proceed: true })
  })

  it('evaluates Stripe gating before balance and preference gates', () => {
    // A disabled, above-threshold wallet with no Stripe must still report the
    // Stripe gate first so callers degrade gracefully without leaking config.
    const decision = decideAutoTopUp({
      cooldownUntil: null,
      paymentMethodConfigured: false,
      stripeConfigured: false,
      wallet: {
        autoTopUpAmountMicroUsd: 0,
        autoTopUpEnabled: false,
        balanceMicroUsd: 50_000_000,
        lowBalanceAlertMicroUsd: 1_000_000,
      },
    })

    expect(decision).toEqual({
      proceed: false,
      reason: 'stripe_not_configured',
    })
  })
})

describe('cooldown helpers', () => {
  it('treats a future cooldown as active and a past one as lapsed', () => {
    const now = new Date('2026-06-25T00:00:00.000Z')

    expect(
      isWithinAutoTopUpCooldown(new Date(now.getTime() + 1), now),
    ).toBe(true)
    expect(
      isWithinAutoTopUpCooldown(new Date(now.getTime() - 1), now),
    ).toBe(false)
    expect(isWithinAutoTopUpCooldown(null, now)).toBe(false)
  })

  it('extends the cooldown by the fixed window', () => {
    const now = new Date('2026-06-25T00:00:00.000Z')

    expect(nextAutoTopUpCooldownUntil(now).getTime()).toBe(
      now.getTime() + AUTO_TOP_UP_COOLDOWN_MS,
    )
  })
})
