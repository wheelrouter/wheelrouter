import { describe, expect, it, vi } from 'vitest'

import { auditPendingManagedReconciliation } from './managed-reconciliation-audit.server'
import type { ManagedCoreConfig } from './sub2api-managed-client.server'

const config: ManagedCoreConfig = {
  adminKey: 'not-exposed', environment: 'test', groupId: 1, instanceId: 'sandbox-a',
  maxRequestCostMicroUsd: 1, origin: 'http://127.0.0.1:8091', secret: 'x'.repeat(32),
}

describe('managed reconciliation audit database boundary', () => {
  it('passes only the exact managed scope and advances a keyset cursor', async () => {
    const createdAt = new Date('2026-09-22T00:00:00.000Z')
    const fullPage = Array.from({ length: 500 }, (_, index) => ({
      createdAt, errorMessage: 'native_receipt_pending', id: `id-${String(index).padStart(3, '0')}`,
      providerRequestId: 'client:redacted', streamAccountingState: 'pending',
    }))
    const loadPage = vi.fn()
      .mockResolvedValueOnce(fullPage)
      .mockResolvedValueOnce([])
    const result = await auditPendingManagedReconciliation({ config, now: new Date('2026-09-22T01:00:00.000Z') }, { loadPage })
    expect(loadPage).toHaveBeenNthCalledWith(1, {
      cursor: null, limit: 500,
      scope: { environment: 'test', instanceId: 'sandbox-a', origin: 'http://127.0.0.1:8091' },
    })
    expect(loadPage).toHaveBeenNthCalledWith(2, {
      cursor: { createdAt, id: 'id-499' }, limit: 500,
      scope: { environment: 'test', instanceId: 'sandbox-a', origin: 'http://127.0.0.1:8091' },
    })
    expect(result.totals.pending_records).toBe(500)
    expect(JSON.stringify(result)).not.toContain('not-exposed')
    expect(JSON.stringify(result)).not.toContain('client:redacted')
  })
})
