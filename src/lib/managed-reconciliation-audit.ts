export const MANAGED_RECONCILIATION_AUDIT_PAGE_SIZE_MAX = 100

export type ManagedReconciliationAuditRow = {
  createdAt: Date
  errorMessage: string | null
  providerRequestId: string | null
  streamAccountingState: string | null
}

export type ManagedReconciliationAuditGroup = {
  action: 'automatic_poll' | 'manual_binding' | 'manual_review'
  age: 'under_5m' | '5m_to_1h' | '1h_to_24h' | '1d_to_7d' | 'over_7d'
  count: number
  reason: 'native_receipt_pending' | 'response_header_missing' | 'invalid_binding_marker' | 'other_pending_reason'
  state: 'pending_bound' | 'pending_unbound' | 'pending_invalid_binding'
}

export function buildManagedReconciliationAudit(input: {
  now: Date
  page?: number
  pageSize?: number
  rows: ManagedReconciliationAuditRow[]
}) {
  if (!Number.isFinite(input.now.getTime())) throw new Error('managed_reconciliation_audit_invalid_now')
  const page = strictPositiveInteger(input.page ?? 1, 'page')
  const pageSize = strictPositiveInteger(input.pageSize ?? 25, 'page_size')
  if (pageSize > MANAGED_RECONCILIATION_AUDIT_PAGE_SIZE_MAX) {
    throw new Error('managed_reconciliation_audit_page_size_invalid')
  }

  const grouped = new Map<string, ManagedReconciliationAuditGroup>()
  for (const row of input.rows) {
    if (row.streamAccountingState !== 'pending') continue
    const group = classify(row, input.now)
    const key = `${group.age}\0${group.state}\0${group.reason}\0${group.action}`
    const existing = grouped.get(key)
    if (existing) existing.count++
    else grouped.set(key, { ...group, count: 1 })
  }

  const groups = [...grouped.values()].sort((left, right) =>
    left.age.localeCompare(right.age) || left.state.localeCompare(right.state) || left.reason.localeCompare(right.reason))
  const totalGroups = groups.length
  const start = (page - 1) * pageSize
  return {
    object: 'managed_reconciliation_audit' as const,
    scope: 'configured_managed_instance_environment_origin' as const,
    totals: {
      pending_records: groups.reduce((sum, group) => sum + group.count, 0),
      groups: totalGroups,
    },
    pagination: {
      page,
      page_size: pageSize,
      total_groups: totalGroups,
      has_more: start + pageSize < totalGroups,
    },
    groups: groups.slice(start, start + pageSize),
  }
}

function classify(row: ManagedReconciliationAuditRow, now: Date) {
  const ageMilliseconds = Math.max(0, now.getTime() - row.createdAt.getTime())
  const age: ManagedReconciliationAuditGroup['age'] = ageMilliseconds < 5 * 60_000 ? 'under_5m'
    : ageMilliseconds < 60 * 60_000 ? '5m_to_1h'
      : ageMilliseconds < 24 * 60 * 60_000 ? '1h_to_24h'
        : ageMilliseconds < 7 * 24 * 60 * 60_000 ? '1d_to_7d'
          : 'over_7d'
  if (row.providerRequestId === null) {
    return { action: 'manual_binding' as const, age, reason: 'response_header_missing' as const, state: 'pending_unbound' as const }
  }
  if (!row.providerRequestId.startsWith('client:') || row.providerRequestId.length <= 'client:'.length) {
    return { action: 'manual_review' as const, age, reason: 'invalid_binding_marker' as const, state: 'pending_invalid_binding' as const }
  }
  return {
    action: 'automatic_poll' as const,
    age,
    reason: row.errorMessage === 'native_receipt_pending' ? 'native_receipt_pending' as const : 'other_pending_reason' as const,
    state: 'pending_bound' as const,
  }
}

function strictPositiveInteger(value: number, field: string) {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`managed_reconciliation_audit_${field}_invalid`)
  return value
}
