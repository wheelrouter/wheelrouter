import { describe, expect, it, vi } from 'vitest'

import { LOW_BALANCE_RECOVERY_HREF } from '#/lib/billing-low-balance-reminder'
import { deliverLowBalanceReminder } from '#/lib/billing-low-balance-reminder-delivery'

const input = {
  currentBalanceMicroUsd: 250_000,
  lastDeliveredAt: null,
  lowBalanceAlerts: true,
  now: new Date('2026-09-26T00:00:00.000Z'),
  thresholdMicroUsd: 1_000_000,
}

describe('deliverLowBalanceReminder', () => {
  it('delivers only the metadata-only policy projection', async () => {
    const deliver = vi.fn(async () => undefined)
    const result = await deliverLowBalanceReminder(input, { deliver })

    expect(result).toEqual({ status: 'delivered' })
    expect(Object.isFrozen(result)).toBe(true)
    expect(deliver).toHaveBeenCalledOnce()
    expect(deliver).toHaveBeenCalledWith({
      balanceBand: 'below_threshold',
      deficitMicroUsd: 750_000,
      kind: 'low_balance',
      recoveryHref: LOW_BALANCE_RECOVERY_HREF,
      severity: 'warning',
    })
    expect(JSON.stringify(deliver.mock.calls)).not.toMatch(
      /email|user|workspace|api.key|payment|stripe|model|generation|raw.error|secret/i,
    )
  })

  it.each([
    [
      'preference_disabled',
      { ...input, lowBalanceAlerts: false },
    ],
    [
      'balance_above_threshold',
      { ...input, currentBalanceMicroUsd: 1_000_001 },
    ],
    [
      'cooldown_active',
      {
        ...input,
        lastDeliveredAt: new Date('2026-09-25T23:59:59.999Z'),
      },
    ],
  ] as const)('does not contact the transport for %s', async (reason, candidate) => {
    const deliver = vi.fn(async () => undefined)

    await expect(
      deliverLowBalanceReminder(candidate, { deliver }),
    ).resolves.toEqual({ reason, status: 'skipped' })
    expect(deliver).not.toHaveBeenCalled()
  })

  it('normalizes transport failures without leaking the thrown value', async () => {
    const privateFailure = new Error('private recipient and provider response')
    const result = await deliverLowBalanceReminder(input, {
      deliver: async () => {
        throw privateFailure
      },
    })

    expect(result).toEqual({ reason: 'delivery_failed', status: 'failed' })
    expect(Object.isFrozen(result)).toBe(true)
    expect(JSON.stringify(result)).not.toContain(privateFailure.message)
  })

  it('does not contact the transport when policy input is invalid', async () => {
    const deliver = vi.fn(async () => undefined)

    await expect(
      deliverLowBalanceReminder(
        { ...input, thresholdMicroUsd: Number.NaN },
        { deliver },
      ),
    ).rejects.toThrow('Invalid low-balance reminder input.')
    expect(deliver).not.toHaveBeenCalled()
  })
})
