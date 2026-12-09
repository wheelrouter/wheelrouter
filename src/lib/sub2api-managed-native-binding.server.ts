import { and, eq, ne, sql } from 'drizzle-orm'

import { db } from '#/db'
import { usageEvent } from '#/db/schema'
import { createManagedCoreClient, type ManagedCoreConfig } from './sub2api-managed-client.server'
import { readNativeImageUsageReceipt, readNativeUsageReceipt } from './sub2api-managed-receipt'
import { reconcileManagedUsage } from './sub2api-managed-reconciliation.server'

export type ManagedNativeBindingInput = {
  environment: 'test' | 'live'
  generationId: string
  instanceId: string
  nativeKeyId: number
  nativeRequestId: string
  nativeUserId: number
  wheelrouterRequestId: string
}

type BindingTarget = {
  apiType: string
  nativeEnvironment: 'test' | 'live' | null
  nativeInstanceId: string | null
  nativeKeyId: number | null
  nativeRequestId: string | null
  nativeUserId: number | null
  providerRequestId: string | null
  streamAccountingState: string | null
}

type Dependencies = {
  loadTarget?: (generationId: string) => Promise<BindingTarget | null>
  verifyReceipt?: (target: BindingTarget, input: ManagedNativeBindingInput, config: ManagedCoreConfig) => Promise<void>
  bind?: (input: ManagedNativeBindingInput, providerRequestId: string) => Promise<'bound' | 'already_bound'>
  reconcile?: typeof reconcileManagedUsage
}

/**
 * Bind an operator-supplied native request id only after both sides of the
 * ownership tuple are proved. This never dispatches inference and never
 * fabricates cost; the ordinary exact-receipt reconciler remains authoritative.
 */
export async function bindManagedNativeRequest(
  input: ManagedNativeBindingInput,
  config: ManagedCoreConfig,
  dependencies: Dependencies = {},
) {
  validateInput(input)
  if (input.instanceId !== config.instanceId || input.environment !== config.environment) {
    throw new Error('managed_native_binding_target_mismatch')
  }
  const loadTarget = dependencies.loadTarget ?? defaultLoadTarget
  const target = await loadTarget(input.generationId)
  assertTarget(target, input)
  const providerRequestId = `client:${input.nativeRequestId}`
  if (target!.providerRequestId && target!.providerRequestId !== providerRequestId) {
    throw new Error('managed_native_binding_conflict')
  }
  const verifyReceipt = dependencies.verifyReceipt ?? defaultVerifyReceipt
  await verifyReceipt(target!, input, config)
  const bind = dependencies.bind ?? defaultBind
  const binding = await bind(input, providerRequestId)
  const reconcile = dependencies.reconcile ?? reconcileManagedUsage
  const reconciliation = await reconcile(input.generationId, config)
  return { binding, reconciliation }
}

function validateInput(input: ManagedNativeBindingInput) {
  const safeId = (value: string, maximum: number) =>
    typeof value === 'string' && value.length >= 1 && value.length <= maximum && /^[a-zA-Z0-9._:-]+$/.test(value)
  if (!safeId(input.generationId, 255) || !safeId(input.wheelrouterRequestId, 255) ||
      !safeId(input.nativeRequestId, 128) || !safeId(input.instanceId, 100) ||
      !['test', 'live'].includes(input.environment) ||
      !Number.isSafeInteger(input.nativeUserId) || input.nativeUserId < 1 ||
      !Number.isSafeInteger(input.nativeKeyId) || input.nativeKeyId < 1) {
    throw new Error('managed_native_binding_invalid')
  }
}

function assertTarget(target: BindingTarget | null, input: ManagedNativeBindingInput): asserts target is BindingTarget {
  if (!target || target.nativeInstanceId !== input.instanceId || target.nativeEnvironment !== input.environment ||
      target.nativeUserId !== input.nativeUserId || target.nativeKeyId !== input.nativeKeyId ||
      target.nativeRequestId !== input.wheelrouterRequestId) {
    throw new Error('managed_native_binding_ownership_mismatch')
  }
  if (target.streamAccountingState === 'finalized') throw new Error('managed_native_binding_already_finalized')
  if (target.streamAccountingState !== 'pending') throw new Error('managed_native_binding_state_invalid')
}

async function defaultLoadTarget(generationId: string): Promise<BindingTarget | null> {
  const [target] = await db.select({
    apiType: usageEvent.apiType,
    nativeEnvironment: usageEvent.nativeEnvironment,
    nativeInstanceId: usageEvent.nativeInstanceId,
    nativeKeyId: usageEvent.nativeKeyId,
    nativeRequestId: usageEvent.nativeRequestId,
    nativeUserId: usageEvent.nativeUserId,
    providerRequestId: usageEvent.providerRequestId,
    streamAccountingState: usageEvent.streamAccountingState,
  }).from(usageEvent).where(eq(usageEvent.id, generationId)).limit(1)
  return target ?? null
}

async function defaultVerifyReceipt(target: BindingTarget, input: ManagedNativeBindingInput, config: ManagedCoreConfig) {
  const requestId = `client:${input.nativeRequestId}`
  const query = new URLSearchParams({
    user_id: String(input.nativeUserId), api_key_id: String(input.nativeKeyId), request_id: requestId, page_size: '2',
  })
  const result = await createManagedCoreClient(config).request<{ items: unknown; total: number }>(`/admin/usage?${query}`)
  if (!Number.isSafeInteger(result.total) || result.total !== 1) {
    throw new Error(result.total === 0 ? 'managed_native_binding_receipt_not_found' : 'managed_native_binding_receipt_ambiguous')
  }
  const reader = target.apiType === 'images' ? readNativeImageUsageReceipt : readNativeUsageReceipt
  const receipt = reader(result.items, {
    requestId: input.nativeRequestId, userId: input.nativeUserId, keyId: input.nativeKeyId,
  })
  if (!receipt) throw new Error('managed_native_binding_receipt_not_found')
}

async function defaultBind(input: ManagedNativeBindingInput, providerRequestId: string) {
  return db.transaction(async tx => {
    // Serialize this native id across app instances before checking uniqueness.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${input.instanceId}:${input.environment}:${providerRequestId}`}))`)
    const [target] = await tx.select({
      providerRequestId: usageEvent.providerRequestId,
      streamAccountingState: usageEvent.streamAccountingState,
    }).from(usageEvent).where(and(
      eq(usageEvent.id, input.generationId), eq(usageEvent.nativeInstanceId, input.instanceId),
      eq(usageEvent.nativeEnvironment, input.environment), eq(usageEvent.nativeUserId, input.nativeUserId),
      eq(usageEvent.nativeKeyId, input.nativeKeyId), eq(usageEvent.nativeRequestId, input.wheelrouterRequestId),
    )).for('update')
    if (!target) throw new Error('managed_native_binding_ownership_mismatch')
    if (target.streamAccountingState !== 'pending') throw new Error('managed_native_binding_state_invalid')
    if (target.providerRequestId === providerRequestId) return 'already_bound' as const
    if (target.providerRequestId !== null) throw new Error('managed_native_binding_conflict')
    const [duplicate] = await tx.select({ id: usageEvent.id }).from(usageEvent).where(and(
      eq(usageEvent.nativeInstanceId, input.instanceId), eq(usageEvent.nativeEnvironment, input.environment),
      eq(usageEvent.providerRequestId, providerRequestId), ne(usageEvent.id, input.generationId),
    )).limit(1)
    if (duplicate) throw new Error('managed_native_binding_duplicate')
    await tx.update(usageEvent).set({ providerRequestId }).where(eq(usageEvent.id, input.generationId))
    return 'bound' as const
  })
}
