import { describe, expect, it } from 'vitest'

import {
  getProviderChannelNextRecoveryProbeAt,
  isProviderChannelRecoveryProbeDue,
  PROVIDER_CHANNEL_RECOVERY_MAX_DELAY_MS,
  type ProviderChannelRecoveryState,
} from '#/lib/ai/provider-channel-recovery-policy'

const lastFailureAt = new Date('2026-09-24T00:00:00.000Z')

describe('provider channel recovery policy', () => {
  it.each([
    { failureCount: 3, delayMs: 30_000 },
    { failureCount: 4, delayMs: 60_000 },
    { failureCount: 5, delayMs: 120_000 },
    { failureCount: 6, delayMs: 240_000 },
    { failureCount: 7, delayMs: 480_000 },
    { failureCount: 8, delayMs: PROVIDER_CHANNEL_RECOVERY_MAX_DELAY_MS },
    { failureCount: 1000, delayMs: PROVIDER_CHANNEL_RECOVERY_MAX_DELAY_MS },
  ])(
    'schedules failure count $failureCount after $delayMs ms',
    ({ failureCount, delayMs }) => {
      expect(
        getProviderChannelNextRecoveryProbeAt(
          state({ failureCount }),
        )?.getTime(),
      ).toBe(lastFailureAt.getTime() + delayMs)
    },
  )

  it('is due exactly at the deterministic probe boundary', () => {
    const channel = state({ failureCount: 5 })
    const nextProbeAt = getProviderChannelNextRecoveryProbeAt(channel)

    expect(nextProbeAt).not.toBeNull()
    expect(
      isProviderChannelRecoveryProbeDue(
        channel,
        new Date(nextProbeAt!.getTime() - 1),
      ),
    ).toBe(false)
    expect(isProviderChannelRecoveryProbeDue(channel, nextProbeAt!)).toBe(true)
    expect(
      getProviderChannelNextRecoveryProbeAt(channel)?.getTime(),
    ).toBe(nextProbeAt!.getTime())
  })

  it.each(['enabled', 'disabled'] as const)(
    '%s channels do not receive automatic recovery probes',
    status => {
      const channel = state({ status })
      expect(getProviderChannelNextRecoveryProbeAt(channel)).toBeNull()
      expect(
        isProviderChannelRecoveryProbeDue(
          channel,
          new Date('2026-09-25T00:00:00.000Z'),
        ),
      ).toBe(false)
    },
  )

  it.each([-1, 0, 2, 3.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'fails closed for malformed failure count %s',
    failureCount => {
      const channel = state({ failureCount })
      expect(getProviderChannelNextRecoveryProbeAt(channel)).toBeNull()
      expect(
        isProviderChannelRecoveryProbeDue(
          channel,
          new Date('2026-09-25T00:00:00.000Z'),
        ),
      ).toBe(false)
    },
  )

  it.each([
    new Date(Number.NaN),
    new Date(-1),
    new Date(8_640_000_000_000_000),
    'not-a-date' as unknown as Date,
  ])('fails closed for malformed or overflowing last failure date %s', date => {
    const channel = state({ lastFailureAt: date })
    expect(getProviderChannelNextRecoveryProbeAt(channel)).toBeNull()
    expect(
      isProviderChannelRecoveryProbeDue(
        channel,
        new Date('2026-09-25T00:00:00.000Z'),
      ),
    ).toBe(false)
  })

  it.each([
    new Date(Number.NaN),
    new Date(-1),
    'not-a-date' as unknown as Date,
  ])(
    'fails closed for malformed current time %s',
    now => {
      expect(isProviderChannelRecoveryProbeDue(state({}), now)).toBe(false)
    },
  )
})

function state(
  overrides: Partial<ProviderChannelRecoveryState>,
): ProviderChannelRecoveryState {
  return {
    failureCount: 3,
    lastFailureAt,
    status: 'degraded',
    ...overrides,
  }
}
