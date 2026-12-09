import { and, eq, sql } from 'drizzle-orm'
import { db } from '#/db'
import { usageEvent } from '#/db/schema'
import { settleApiKeyTokens } from './api-key-token-limit.server'
import { createManagedCoreClient, readManagedCoreConfig, type ManagedCoreConfig } from './sub2api-managed-client.server'
import { readNativeImageUsageReceipt, readNativeUsageReceipt } from './sub2api-managed-receipt'

/** Poll receipts only. Never replay inference or debit a WR wallet. The stored
 * instance/environment/owner/request tuple is the authority after restarts. */
export async function reconcileManagedUsage(generationId: string, config: ManagedCoreConfig, transport: typeof fetch = fetch) {
  const [usage] = await db.select().from(usageEvent).where(eq(usageEvent.id, generationId)).limit(1)
  if (!usage || usage.nativeInstanceId !== config.instanceId || usage.nativeEnvironment !== config.environment ||
      usage.nativeOrigin !== config.origin || !usage.nativeUserId || !usage.nativeKeyId || !usage.nativeRequestId) {
    throw new Error('managed_core_reconciliation_target_mismatch')
  }
  if (usage.streamAccountingState === 'finalized') return 'finalized' as const
  if (usage.streamAccountingState !== 'pending') throw new Error('managed_core_reconciliation_state_invalid')
  await db.update(usageEvent).set({ nativeCheckedAt: new Date() }).where(eq(usageEvent.id, generationId))
  if (!usage.providerRequestId?.startsWith('client:')) return 'pending' as const
  const query = new URLSearchParams({ user_id: String(usage.nativeUserId), api_key_id: String(usage.nativeKeyId),
    request_id: usage.providerRequestId, page_size: '100' })
  const result = await createManagedCoreClient(config, transport).request<{ items: unknown; total: number }>(`/admin/usage?${query}`)
  // Native supports request_id filtering. Truncated/ambiguous evidence cannot settle money.
  if (!Number.isSafeInteger(result.total) || result.total > 100 || result.total < 0) throw new Error('managed_core_receipt_invalid')
  const receiptReader = usage.apiType === 'images'
    ? readNativeImageUsageReceipt
    : readNativeUsageReceipt
  const receipt = receiptReader(result.items, {
    requestId: usage.providerRequestId.slice('client:'.length), userId: usage.nativeUserId, keyId: usage.nativeKeyId,
  })
  if (!receipt) return 'pending' as const
  await db.transaction(async tx => {
    const [current] = await tx.select().from(usageEvent).where(eq(usageEvent.id, generationId)).for('update')
    if (!current) throw new Error('managed_core_usage_missing')
    if (current.streamAccountingState === 'finalized') {
      if (current.nativeReceiptId !== receipt.nativeReceiptId || current.nativeCostUsd !== receipt.nativeCostUsd) throw new Error('managed_core_receipt_changed')
      return
    }
    // Nested savepoint shares this transaction: no crash window between the
    // display projection and releasing the estimated key/workspace budget hold.
    const settled = await settleApiKeyTokens({ requestId: usage.nativeRequestId!, actualTokens: receipt.totalTokens }, tx)
    if (settled.state === 'missing') throw new Error('managed_core_reservation_missing')
    await tx.update(usageEvent).set({ ...receipt, streamAccountingState: 'finalized',
      streamAccountingClosedAt: new Date(), errorMessage: null,
    }).where(eq(usageEvent.id, generationId))
  })
  return 'finalized' as const
}

export async function reconcilePendingManagedUsage(limit = 50) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('invalid_reconciliation_batch')
  const config = readManagedCoreConfig()
  if (!config) throw new Error('managed_core_disabled')
  const pending = await db.select({ id: usageEvent.id }).from(usageEvent).where(and(
    eq(usageEvent.nativeInstanceId, config.instanceId), eq(usageEvent.nativeEnvironment, config.environment),
    eq(usageEvent.nativeOrigin, config.origin), eq(usageEvent.streamAccountingState, 'pending'),
  )).orderBy(sql`${usageEvent.nativeCheckedAt} asc nulls first`, usageEvent.createdAt).limit(limit)
  const result = { checked: pending.length, finalized: 0, pending: 0, failed: 0 }
  for (const row of pending) {
    try { result[await reconcileManagedUsage(row.id, config)]++ }
    catch { result.failed++ } // Preserve pending evidence; never log credentials or raw native responses.
  }
  return result
}
