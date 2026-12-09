import { randomBytes, randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { db } from '#/db'
import { apiKey, sub2apiManagedAccount, sub2apiManagedKey, user, workspace } from '#/db/schema'
import { createManagedCoreClient, openManagedSecret, readManagedCoreConfig, sealManagedSecret, type ManagedCoreConfig, type NativeKey } from './sub2api-managed-client.server'

export async function ensureManagedCoreAccount(userId: string, config: ManagedCoreConfig) {
  const [owner] = await db.select({ id: user.id }).from(user).where(eq(user.id, userId)).limit(1)
  if (!owner) throw new Error('managed_core_user_missing')
  const proposedId = randomUUID()
  await db.insert(sub2apiManagedAccount).values({
    id: proposedId, userId, environment: config.environment, instanceId: config.instanceId,
    origin: config.origin, groupId: config.groupId,
    coreEmail: `wr-${proposedId}@accounts.wheelrouter.invalid`,
    passwordEncrypted: sealManagedSecret(randomBytes(32).toString('base64url'), proposedId, config),
  }).onConflictDoNothing({ target: [sub2apiManagedAccount.userId, sub2apiManagedAccount.environment] })
  const [account] = await db.select().from(sub2apiManagedAccount).where(and(
    eq(sub2apiManagedAccount.userId, userId), eq(sub2apiManagedAccount.environment, config.environment),
  )).limit(1)
  if (!account || account.instanceId !== config.instanceId || account.origin !== config.origin || account.groupId !== config.groupId) {
    throw new Error('managed_core_account_migration_required')
  }
  if (account.coreUserId) return { ...account, coreUserId: account.coreUserId }
  const client = createManagedCoreClient(config)
  const created = await client.provision({ email: account.coreEmail, localUserId: userId,
    password: openManagedSecret(account.passwordEncrypted, account.id, config) })
  // A retry uses the committed credentials; concurrent callers prove the same
  // native identity, never adopt a pre-existing customer by matching email.
  await db.update(sub2apiManagedAccount).set({ coreUserId: created.user.id })
    .where(eq(sub2apiManagedAccount.id, account.id))
  return { ...account, coreUserId: created.user.id }
}

export async function getManagedCoreBalance(userId: string) {
  const config = readManagedCoreConfig()
  if (!config) return null
  const account = await ensureManagedCoreAccount(userId, config)
  const native = await createManagedCoreClient(config).getUser(account.coreUserId, account.coreEmail)
  const balanceMicroUsd = Math.round(native.balance * 1_000_000)
  if (!Number.isSafeInteger(balanceMicroUsd)) throw new Error('managed_core_balance_invalid')
  return { balanceMicroUsd, environment: config.environment }
}

export async function getManagedCoreCreditSummary(userId: string) {
  const config = readManagedCoreConfig()
  if (!config) return null
  const account = await ensureManagedCoreAccount(userId, config)
  const client = createManagedCoreClient(config)
  const query = new URLSearchParams({ user_id: String(account.coreUserId), nocache: 'true', timezone: 'UTC',
    start_date: account.createdAt.toISOString().slice(0, 10), end_date: new Date().toISOString().slice(0, 10) })
  const [native, stats] = await Promise.all([
    client.getUser(account.coreUserId, account.coreEmail),
    client.request<{ total_actual_cost: number }>(`/admin/usage/stats?${query}`),
  ])
  if (typeof stats.total_actual_cost !== 'number' || !Number.isFinite(stats.total_actual_cost) || stats.total_actual_cost < 0) {
    throw new Error('managed_core_usage_invalid')
  }
  const balanceMicroUsd = Math.round(native.balance * 1_000_000)
  const totalUsageMicroUsd = Math.round(stats.total_actual_cost * 1_000_000)
  // Net funded credits = authoritative remaining balance + actual debits.
  // Query native totals rather than assuming all usage was observed locally.
  const totalCreditsMicroUsd = Math.round((native.balance + stats.total_actual_cost) * 1_000_000)
  if (![balanceMicroUsd, totalUsageMicroUsd, totalCreditsMicroUsd].every(Number.isSafeInteger)) throw new Error('managed_core_usage_invalid')
  return { balanceMicroUsd, totalUsageMicroUsd, totalCreditsMicroUsd, environment: config.environment }
}

/** Called only after WR authentication. Ownership is checked again here so a
 * stale/forged actor cannot mint a native key in another workspace's wallet. */
export async function resolveManagedCoreKey(input: { userId: string; apiKeyId: string }, config: ManagedCoreConfig) {
  const [localKey] = await db.select({ owner: workspace.userId, key: apiKey })
    .from(apiKey).innerJoin(workspace, eq(apiKey.workspaceId, workspace.id))
    .where(eq(apiKey.id, input.apiKeyId)).limit(1)
  if (!localKey || localKey.owner !== input.userId || localKey.key.revokedAt || localKey.key.disabledAt ||
      (localKey.key.expiresAt && localKey.key.expiresAt <= new Date())) throw new Error('managed_core_key_not_authorized')
  const { assertNoManagedCoreDebt } = await import('./sub2api-managed-adjustment.server')
  await assertNoManagedCoreDebt({ environment: config.environment, instanceId: config.instanceId, userId: input.userId })
  const account = await ensureManagedCoreAccount(input.userId, config)
  const client = createManagedCoreClient(config)
  await client.getUser(account.coreUserId, account.coreEmail)
  const id = randomUUID()
  await db.insert(sub2apiManagedKey).values({ id, accountId: account.id, apiKeyId: input.apiKeyId,
    keyEncrypted: sealManagedSecret(`sk-wrm-${randomBytes(32).toString('hex')}`, id, config),
  }).onConflictDoNothing({ target: [sub2apiManagedKey.accountId, sub2apiManagedKey.apiKeyId] })
  const [mapping] = await db.select().from(sub2apiManagedKey).where(and(
    eq(sub2apiManagedKey.accountId, account.id), eq(sub2apiManagedKey.apiKeyId, input.apiKeyId),
  )).limit(1)
  if (!mapping) throw new Error('managed_core_key_missing')
  const rawKey = openManagedSecret(mapping.keyEncrypted, mapping.id, config)
  const name = `WheelRouter ${input.apiKeyId}`
  let key = await client.findKey(account.coreUserId, rawKey)
  if (!key && mapping.coreKeyId) throw new Error('managed_core_key_removed') // Never resurrect an operator-revoked key.
  if (!key) {
    const token = await client.login({ email: account.coreEmail, coreUserId: account.coreUserId,
      password: openManagedSecret(account.passwordEncrypted, account.id, config) })
    try {
      key = await client.request<NativeKey>('/keys', { method: 'POST', token,
        body: { name, group_id: account.groupId, custom_key: rawKey } })
    } catch (error) {
      // Durable custom key uniqueness survives HTTP idempotency TTL and crash.
      key = await client.findKey(account.coreUserId, rawKey)
      if (!key) throw error
    }
  }
  if (!key || key.user_id !== account.coreUserId || key.group_id !== account.groupId || key.name !== name ||
      key.key !== rawKey || key.status !== 'active' || !Number.isSafeInteger(key.id) || key.id < 1 ||
      (mapping.coreKeyId !== null && mapping.coreKeyId !== key.id)) throw new Error('managed_core_key_mismatch')
  await db.update(sub2apiManagedKey).set({ coreKeyId: key.id }).where(eq(sub2apiManagedKey.id, mapping.id))
  return { apiKey: rawKey, coreKeyId: key.id, coreUserId: account.coreUserId, accountId: account.id }
}
