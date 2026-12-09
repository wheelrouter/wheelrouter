import { describe, expect, it } from 'vitest'

import {
  LOW_BALANCE_RECOVERY_HREF,
  LOW_BALANCE_REMINDER_COOLDOWN_MS,
  LOW_BALANCE_REMINDER_INPUT_ERROR,
  decideLowBalanceReminder,
  type LowBalanceReminderInput,
} from '#/lib/billing-low-balance-reminder'

const NOW = new Date('2026-09-26T00:00:00.000Z')

const READY_INPUT: LowBalanceReminderInput = {
  currentBalanceMicroUsd: 250_000,
  lowBalanceAlerts: true,
  now: NOW,
  thresholdMicroUsd: 1_000_000,
}

describe('decideLowBalanceReminder', () => {
  it('queues a frozen metadata-only reminder below the threshold', () => {
    const decision = decideLowBalanceReminder(READY_INPUT)

    expect(decision).toEqual({
      action: 'queue',
      reminder: {
        balanceBand: 'below_threshold',
        deficitMicroUsd: 750_000,
        kind: 'low_balance',
        recoveryHref: LOW_BALANCE_RECOVERY_HREF,
        severity: 'warning',
      },
    })
    expect(Object.isFrozen(decision)).toBe(true)
    expect(decision.action).toBe('queue')
    if (decision.action === 'queue') {
      expect(Object.isFrozen(decision.reminder)).toBe(true)
    }
  })

  it('treats the threshold as inclusive', () => {
    expect(
      decideLowBalanceReminder({
        ...READY_INPUT,
        currentBalanceMicroUsd: 1_000_000,
      }),
    ).toEqual({
      action: 'queue',
      reminder: {
        balanceBand: 'at_threshold',
        deficitMicroUsd: 0,
        kind: 'low_balance',
        recoveryHref: LOW_BALANCE_RECOVERY_HREF,
        severity: 'warning',
      },
    })
  })

  it('uses the zero band at a zero balance, including a zero threshold', () => {
    for (const thresholdMicroUsd of [0, 1_000_000]) {
      const decision = decideLowBalanceReminder({
        ...READY_INPUT,
        currentBalanceMicroUsd: 0,
        thresholdMicroUsd,
      })

      expect(decision.action).toBe('queue')
      if (decision.action === 'queue') {
        expect(decision.reminder.balanceBand).toBe('zero')
        expect(decision.reminder.deficitMicroUsd).toBe(thresholdMicroUsd)
      }
    }
  })

  it('skips above the threshold', () => {
    expect(
      decideLowBalanceReminder({
        ...READY_INPUT,
        currentBalanceMicroUsd: 1_000_001,
      }),
    ).toEqual({ action: 'skip', reason: 'balance_above_threshold' })
  })

  it('honors the preference before an otherwise queueable reminder', () => {
    expect(
      decideLowBalanceReminder({ ...READY_INPUT, lowBalanceAlerts: false }),
    ).toEqual({ action: 'skip', reason: 'preference_disabled' })
  })

  it('keeps every skip result frozen', () => {
    const decision = decideLowBalanceReminder({
      ...READY_INPUT,
      lowBalanceAlerts: false,
    })

    expect(Object.isFrozen(decision)).toBe(true)
  })

  it('skips throughout the fixed 24-hour cooldown', () => {
    for (const elapsedMs of [0, 1, LOW_BALANCE_REMINDER_COOLDOWN_MS - 1]) {
      expect(
        decideLowBalanceReminder({
          ...READY_INPUT,
          lastDeliveredAt: new Date(NOW.getTime() - elapsedMs),
        }),
      ).toEqual({ action: 'skip', reason: 'cooldown_active' })
    }
  })

  it('allows a reminder exactly at and after the cooldown boundary', () => {
    for (const elapsedMs of [
      LOW_BALANCE_REMINDER_COOLDOWN_MS,
      LOW_BALANCE_REMINDER_COOLDOWN_MS + 1,
    ]) {
      expect(
        decideLowBalanceReminder({
          ...READY_INPUT,
          lastDeliveredAt: new Date(NOW.getTime() - elapsedMs),
        }).action,
      ).toBe('queue')
    }
  })

  it('fails closed for invalid amounts with one fixed error', () => {
    const invalidAmounts = [
      -1,
      0.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
    ]

    for (const invalidAmount of invalidAmounts) {
      for (const field of [
        'currentBalanceMicroUsd',
        'thresholdMicroUsd',
      ] as const) {
        expect(() =>
          decideLowBalanceReminder({
            ...READY_INPUT,
            [field]: invalidAmount,
          }),
        ).toThrowError(LOW_BALANCE_REMINDER_INPUT_ERROR)
      }
    }
  })

  it('fails closed for invalid dates even when the preference is disabled', () => {
    const invalidDates: unknown[] = [
      new Date(Number.NaN),
      '2026-09-26T00:00:00.000Z',
      0,
      {},
    ]

    for (const invalidDate of invalidDates) {
      expect(() =>
        decideLowBalanceReminder({
          ...READY_INPUT,
          lowBalanceAlerts: false,
          now: invalidDate as Date,
        }),
      ).toThrowError(LOW_BALANCE_REMINDER_INPUT_ERROR)

      expect(() =>
        decideLowBalanceReminder({
          ...READY_INPUT,
          lastDeliveredAt: invalidDate as Date,
        }),
      ).toThrowError(LOW_BALANCE_REMINDER_INPUT_ERROR)
    }
  })

  it('fails closed when the last delivered timestamp is in the future', () => {
    expect(() =>
      decideLowBalanceReminder({
        ...READY_INPUT,
        lastDeliveredAt: new Date(NOW.getTime() + 1),
      }),
    ).toThrowError(LOW_BALANCE_REMINDER_INPUT_ERROR)
  })

  it('fails closed for an invalid runtime preference', () => {
    expect(() =>
      decideLowBalanceReminder({
        ...READY_INPUT,
        lowBalanceAlerts: 'true' as unknown as boolean,
      }),
    ).toThrowError(LOW_BALANCE_REMINDER_INPUT_ERROR)
  })

  it('never exposes sensitive or delivery-specific fields', () => {
    const serialized = JSON.stringify(decideLowBalanceReminder(READY_INPUT))

    for (const forbidden of [
      'user',
      'email',
      'key',
      'payment',
      'stripe',
      'error',
    ]) {
      expect(serialized.toLowerCase()).not.toContain(forbidden)
    }

    const decision = decideLowBalanceReminder(READY_INPUT)
    expect(decision.action).toBe('queue')
    if (decision.action === 'queue') {
      expect(Object.keys(decision.reminder).sort()).toEqual([
        'balanceBand',
        'deficitMicroUsd',
        'kind',
        'recoveryHref',
        'severity',
      ])
    }
  })
})
