import { and, asc, eq, gt, or } from 'drizzle-orm'

import { db } from '#/db'
import { usageEvent } from '#/db/schema'
import { buildManagedReconciliationAudit } from './managed-reconciliation-audit'
import type { ManagedCoreConfig } from './sub2api-managed-client.server'

const DATABASE_PAGE_SIZE = 500
const DATABASE_PAGE_LIMIT = 200

type AuditDatabaseRow = {
  createdAt: Date
  errorMessage: string | null
  id: string
  providerRequestId: string | null
  streamAccountingState: string | null
}

type AuditScope = Pick<ManagedCoreConfig, 'environment' | 'instanceId' | 'origin'>
type AuditCursor = Pick<AuditDatabaseRow, 'createdAt' | 'id'> | null
type LoadAuditPage = (input: { cursor: AuditCursor; limit: number; scope: AuditScope }) => Promise<AuditDatabaseRow[]>

/** Read-only operational inventory. The query is pinned to the configured
 * native instance/environment/origin and never selects owner, key, request,
 * provider error text beyond the local reason classifier, or content fields. */
export async function auditPendingManagedReconciliation(input: {
  config: ManagedCoreConfig
  now?: Date
  page?: number
  pageSize?: number
}, dependencies: { loadPage?: LoadAuditPage } = {}) {
  const rows: Array<{
    createdAt: Date
    errorMessage: string | null
    providerRequestId: string | null
    streamAccountingState: string | null
  }> = []
  let cursor: { createdAt: Date; id: string } | null = null
  const loadPage = dependencies.loadPage ?? defaultLoadPage
  const scope = { environment: input.config.environment, instanceId: input.config.instanceId, origin: input.config.origin }

  for (let databasePage = 0; databasePage < DATABASE_PAGE_LIMIT; databasePage++) {
    const batch = await loadPage({ cursor, limit: DATABASE_PAGE_SIZE, scope })
    rows.push(...batch.map(({ id: _id, ...row }) => row))
    if (batch.length < DATABASE_PAGE_SIZE) {
      return buildManagedReconciliationAudit({ now: input.now ?? new Date(), page: input.page, pageSize: input.pageSize, rows })
    }
    const last = batch.at(-1)!
    cursor = { createdAt: last.createdAt, id: last.id }
  }
  throw new Error('managed_reconciliation_audit_inventory_limit')
}

async function defaultLoadPage(input: { cursor: AuditCursor; limit: number; scope: AuditScope }) {
  return db.select({
      createdAt: usageEvent.createdAt,
      errorMessage: usageEvent.errorMessage,
      id: usageEvent.id,
      providerRequestId: usageEvent.providerRequestId,
      streamAccountingState: usageEvent.streamAccountingState,
    }).from(usageEvent).where(and(
      eq(usageEvent.nativeInstanceId, input.scope.instanceId),
      eq(usageEvent.nativeEnvironment, input.scope.environment),
      eq(usageEvent.nativeOrigin, input.scope.origin),
      eq(usageEvent.streamAccountingState, 'pending'),
      input.cursor ? or(
        gt(usageEvent.createdAt, input.cursor.createdAt),
        and(eq(usageEvent.createdAt, input.cursor.createdAt), gt(usageEvent.id, input.cursor.id)),
      ) : undefined,
    )).orderBy(asc(usageEvent.createdAt), asc(usageEvent.id)).limit(input.limit)
}
