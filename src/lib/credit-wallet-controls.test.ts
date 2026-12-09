import { describe, expect, it } from 'vitest'

import {
  DEFAULT_AUTO_TOP_UP_AMOUNT_MICRO_USD,
  DEFAULT_LOW_BALANCE_ALERT_MICRO_USD,
  MAX_AUTO_TOP_UP_AMOUNT_USD,
  MAX_LOW_BALANCE_ALERT_USD,
  parseCreditWalletControls,
} from '#/lib/credit-wallet-controls'

describe('parseCreditWalletControls', () => {
  it('converts USD browser inputs to micro-USD preferences', () => {
    const controls = parseCreditWalletControls({
      autoTopUpAmountUsd: '25',
      autoTopUpEnabled: true,
      lowBalanceAlertUsd: '2',
    })

    expect(controls).toEqual({
      autoTopUpAmountMicroUsd: 25_000_000,
      autoTopUpEnabled: true,
      lowBalanceAlertMicroUsd: 2_000_000,
    })
  })

  it('only enables auto-top-up for the literal boolean true', () => {
    expect(
      parseCreditWalletControls({ autoTopUpEnabled: 'true' }).autoTopUpEnabled,
    ).toBe(false)
    expect(
      parseCreditWalletControls({ autoTopUpEnabled: 1 }).autoTopUpEnabled,
    ).toBe(false)
    expect(
      parseCreditWalletControls({ autoTopUpEnabled: true }).autoTopUpEnabled,
    ).toBe(true)
  })

  it('falls back to defaults for missing or invalid amounts', () => {
    const controls = parseCreditWalletControls({
      autoTopUpAmountUsd: 'not-a-number',
      lowBalanceAlertUsd: undefined,
    })

    expect(controls.autoTopUpAmountMicroUsd).toBe(
      DEFAULT_AUTO_TOP_UP_AMOUNT_MICRO_USD,
    )
    expect(controls.lowBalanceAlertMicroUsd).toBe(
      DEFAULT_LOW_BALANCE_ALERT_MICRO_USD,
    )
  })

  it('rejects out-of-range amounts and falls back to defaults', () => {
    const controls = parseCreditWalletControls({
      // Above the auto-top-up max and below the $1 minimum respectively.
      autoTopUpAmountUsd: MAX_AUTO_TOP_UP_AMOUNT_USD + 1,
      lowBalanceAlertUsd: -5,
    })

    expect(controls.autoTopUpAmountMicroUsd).toBe(
      DEFAULT_AUTO_TOP_UP_AMOUNT_MICRO_USD,
    )
    expect(controls.lowBalanceAlertMicroUsd).toBe(
      DEFAULT_LOW_BALANCE_ALERT_MICRO_USD,
    )
  })

  it('allows a zero low-balance threshold but clamps above its max', () => {
    expect(
      parseCreditWalletControls({ lowBalanceAlertUsd: 0 })
        .lowBalanceAlertMicroUsd,
    ).toBe(0)

    expect(
      parseCreditWalletControls({
        lowBalanceAlertUsd: MAX_LOW_BALANCE_ALERT_USD + 1,
      }).lowBalanceAlertMicroUsd,
    ).toBe(DEFAULT_LOW_BALANCE_ALERT_MICRO_USD)
  })
})
