import { describe, expect, it } from 'vitest'

import { buildManagedReconciliationAudit } from './managed-reconciliation-audit'

const now = new Date('2026-09-22T12:00:00.000Z')
const row = (minutes: number, providerRequestId: string | null, errorMessage = 'native_receipt_pending') => ({
  createdAt: new Date(now.getTime() - minutes * 60_000), errorMessage, providerRequestId, streamAccountingState: 'pending',
})

describe('managed reconciliation audit', () => {
  it('classifies age boundaries and gives only automatic or manual actions', () => {
    const result = buildManagedReconciliationAudit({ now, rows: [
      row(0, 'client:native-a'), row(5, 'client:native-b'), row(60, null), row(1_440, 'bad-marker'), row(10_080, 'client:native-c', 'private upstream error'),
    ] })
    expect(result.groups).toEqual(expect.arrayContaining([
      expect.objectContaining({ age: 'under_5m', action: 'automatic_poll', reason: 'native_receipt_pending' }),
      expect.objectContaining({ age: '5m_to_1h', action: 'automatic_poll' }),
      expect.objectContaining({ age: '1h_to_24h', action: 'manual_binding', reason: 'response_header_missing' }),
      expect.objectContaining({ age: '1d_to_7d', action: 'manual_review', reason: 'invalid_binding_marker' }),
      expect.objectContaining({ age: 'over_7d', action: 'automatic_poll', reason: 'other_pending_reason' }),
    ]))
  })

  it('aggregates identical classifications and paginates groups without identifiers', () => {
    const first = buildManagedReconciliationAudit({ now, page: 1, pageSize: 1, rows: [row(1, null), row(2, null), row(60, 'client:a')] })
    const second = buildManagedReconciliationAudit({ now, page: 2, pageSize: 1, rows: [row(1, null), row(2, null), row(60, 'client:a')] })
    expect(first.totals).toEqual({ pending_records: 3, groups: 2 })
    expect(first.pagination.has_more).toBe(true)
    expect(second.groups).toHaveLength(1)
    const serialized = JSON.stringify({ first, second })
    expect(serialized).not.toContain('client:')
    expect(serialized).not.toContain('native-a')
    expect(serialized).not.toContain('private upstream error')
  })

  it('ignores non-pending rows and rejects invalid pagination boundaries', () => {
    expect(buildManagedReconciliationAudit({ now, rows: [{ ...row(1, null), streamAccountingState: 'finalized' }] }).totals.pending_records).toBe(0)
    expect(() => buildManagedReconciliationAudit({ now, page: 0, rows: [] })).toThrow('managed_reconciliation_audit_page_invalid')
    expect(() => buildManagedReconciliationAudit({ now, pageSize: 101, rows: [] })).toThrow('managed_reconciliation_audit_page_size_invalid')
    expect(() => buildManagedReconciliationAudit({ now: new Date('invalid'), rows: [] })).toThrow('managed_reconciliation_audit_invalid_now')
  })
})
