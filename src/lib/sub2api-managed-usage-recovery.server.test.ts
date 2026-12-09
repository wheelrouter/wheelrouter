import { describe, expect, it, vi } from 'vitest'

import { completeManagedUsageRecovery } from './sub2api-managed-usage-recovery.server'

const config = {
  adminKey: 'test-only-admin',
  environment: 'test' as const,
  groupId: 1,
  instanceId: 'sandbox-recovery',
  maxRequestCostMicroUsd: 1_000_000,
  origin: 'http://127.0.0.1:8091',
  secret: 'test-only-secret-at-least-32-characters',
}

describe('managed usage recovery completion', () => {
  it('settles when a delayed native receipt appears without marking the hold pending', async () => {
    const reconcileUsage = vi.fn()
      .mockResolvedValueOnce('pending')
      .mockResolvedValueOnce('finalized')
    const finalizeReservation = vi.fn()
    const sleep = vi.fn().mockResolvedValue(undefined)

    await expect(completeManagedUsageRecovery({ config, generationId: 'gen_1', requestId: 'req_1' }, {
      reconcileUsage, finalizeReservation, sleep,
    })).resolves.toBe('finalized')

    expect(reconcileUsage).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledWith(150)
    expect(finalizeReservation).not.toHaveBeenCalled()
  })

  it('persists a missing receipt as pending after the bounded first poll', async () => {
    const reconcileUsage = vi.fn().mockResolvedValue('pending')
    const finalizeReservation = vi.fn().mockResolvedValue({ changed: true, state: 'pending_reconciliation' })
    const sleep = vi.fn().mockResolvedValue(undefined)

    await expect(completeManagedUsageRecovery({ config, generationId: 'gen_2', requestId: 'req_2' }, {
      reconcileUsage, finalizeReservation, sleep,
    })).resolves.toBe('pending')

    expect(reconcileUsage).toHaveBeenCalledTimes(4)
    expect(sleep).toHaveBeenCalledTimes(3)
    expect(finalizeReservation).toHaveBeenCalledOnce()
    expect(finalizeReservation).toHaveBeenCalledWith({
      requestId: 'req_2', outcome: { dispatched: true, kind: 'unknown' },
    })
  })

  it('persists recovery state when the first receipt lookup fails', async () => {
    const reconcileUsage = vi.fn().mockRejectedValue(new Error('native_usage_temporarily_unavailable'))
    const finalizeReservation = vi.fn().mockResolvedValue({ changed: true, state: 'pending_reconciliation' })

    await expect(completeManagedUsageRecovery({ config, generationId: 'gen_3', requestId: 'req_3' }, {
      reconcileUsage, finalizeReservation, sleep: vi.fn(),
    })).rejects.toThrow('native_usage_temporarily_unavailable')

    expect(finalizeReservation).toHaveBeenCalledOnce()
    expect(finalizeReservation).toHaveBeenCalledWith({
      requestId: 'req_3', outcome: { dispatched: true, kind: 'unknown' },
    })
  })
})
