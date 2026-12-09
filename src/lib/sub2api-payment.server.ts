import { randomBytes } from 'node:crypto'
import type { PaymentOrder } from './payment-order'
import { readManagedCoreConfig } from './sub2api-managed-client.server'

type Environment = Readonly<Record<string, string | undefined>>

// Native's handler advertises 128, but its Ent/database constraint is 32.
// 21 random bytes give 168 bits of entropy and 28 base64url characters.
export function createNativePaymentCode() {
  return `wrp_${randomBytes(21).toString('base64url')}`
}

/** Native fulfillment adapter. This is not the inference key and is never
 * exposed through a client server-function response. Public native checkout
 * activation is deliberately gated until managed per-user inference ships. */
export async function grantSub2ApiPaymentCredit(order: PaymentOrder, dependencies: {
  env?: Environment
  fetch?: typeof fetch
} = {}) {
  const env = dependencies.env ?? process.env
  const managed = readManagedCoreConfig(env)
  // Test credit may enter ONLY the separately provisioned, no-egress sandbox.
  if (order.environment !== 'live' && !(managed?.environment === 'test' && managed.instanceId === order.coreInstanceId)) {
    throw new Error('sub2api_test_credit_forbidden')
  }
  if (order.authority !== 'sub2api' || !Number.isSafeInteger(order.coreUserId) ||
      !order.coreUserId || order.coreUserId < 1 || !order.coreInstanceId ||
      !order.coreRedemptionCode || !/^wrp_[a-zA-Z0-9_-]{28}$/.test(order.coreRedemptionCode) ||
      !Number.isSafeInteger(order.amountMicroUsd) || order.amountMicroUsd <= 0) {
    throw new Error('sub2api_payment_target_invalid')
  }
  if (managed ? (managed.environment !== order.environment || managed.instanceId !== order.coreInstanceId) :
      (env.SUB2API_PAYMENT_ENVIRONMENT !== 'live' || env.SUB2API_PAYMENT_INSTANCE_ID !== order.coreInstanceId)) {
    throw new Error('sub2api_payment_target_mismatch')
  }
  const key = managed?.adminKey ?? env.SUB2API_PAYMENT_ADMIN_KEY?.trim()
  let url: URL
  try { url = new URL(managed ? `${managed.origin}/api/v1` : env.SUB2API_PAYMENT_API_BASE_URL ?? '') }
  catch { throw new Error('sub2api_payment_not_configured') }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (!key || /[\r\n]/.test(key) || url.username || url.password || url.search || url.hash ||
      !['/api/v1', '/api/v1/'].includes(url.pathname) ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && loopback))) {
    throw new Error('sub2api_payment_not_configured')
  }
  // The persistent unique code, not the expiring HTTP idempotency cache, is the
  // financial deduplication primitive. Never delete/reissue this code on retry.
  // Independently random and persisted when preparing a native order. Do not
  // derive a redeemable bearer code from the publicly displayed order number.
  const code = order.coreRedemptionCode
  const response = await (dependencies.fetch ?? fetch)(`${url.origin}/api/v1/admin/redeem-codes/create-and-redeem`, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'idempotency-key': code },
    body: JSON.stringify({ code, type: 'balance', value: order.amountMicroUsd / 1_000_000,
      user_id: order.coreUserId, notes: `WheelRouter payment order ${order.id}` }),
  })
  if (!response.ok) throw new Error('sub2api_payment_unavailable')
  type NativeRedeemReceipt = { id?: number; code?: string; type?: string; value?: number; status?: string; used_by?: number }
  const body = await response.json() as {
    code?: number
    data?: { redeem_code?: NativeRedeemReceipt }
  }
  let receipt = body.data?.redeem_code
  // Native's HTTP replay cache redacts bearer codes. Never accept masked proof
  // or mint a new code: read the referenced durable record and verify it fully.
  if (body.code === 0 && receipt?.code !== code && typeof receipt?.id === 'number' &&
      Number.isSafeInteger(receipt.id) && receipt.id > 0) {
    const lookup = await (dependencies.fetch ?? fetch)(`${url.origin}/api/v1/admin/redeem-codes/${receipt.id}`, {
      headers: { 'x-api-key': key }, redirect: 'error', signal: AbortSignal.timeout(10_000),
    })
    if (!lookup.ok) throw new Error('sub2api_payment_unavailable')
    const proof = await lookup.json() as { code?: number; data?: NativeRedeemReceipt }
    if (proof.code !== 0 || proof.data?.id !== receipt.id) throw new Error('sub2api_payment_receipt_mismatch')
    receipt = proof.data
  }
  // Native replay checks used_by, but does not itself compare amount/type after
  // HTTP TTL expiry. Verify every returned field before declaring fulfillment.
  if (body.code !== 0 || receipt?.code !== code || receipt.type !== 'balance' ||
      receipt.status !== 'used' || receipt.used_by !== order.coreUserId ||
      typeof receipt.value !== 'number' || !Number.isFinite(receipt.value) ||
      Math.round(receipt.value * 1_000_000) !== order.amountMicroUsd) {
    throw new Error('sub2api_payment_receipt_mismatch')
  }
}
