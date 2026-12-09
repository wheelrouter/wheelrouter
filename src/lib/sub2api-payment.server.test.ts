import { describe, expect, it, vi } from 'vitest'
import { createNativePaymentCode, grantSub2ApiPaymentCredit } from './sub2api-payment.server'
import type { PaymentOrder } from './payment-order'

const order: PaymentOrder = {
  id: 'fixture-order', userId: 'alice', environment: 'live', authority: 'sub2api',
  amountMicroUsd: 5_000_000, chargeAmountCents: 500, stripeCustomerId: 'cus_fixture',
  stripeCheckoutSessionId: 'cs_fixture', coreUserId: 2, coreInstanceId: 'fixture-core',
  coreRedemptionCode: 'wrp_0123456789012345678901234567', status: 'pending_credit',
}
const env = { SUB2API_PAYMENT_ENVIRONMENT: 'live', SUB2API_PAYMENT_INSTANCE_ID: 'fixture-core',
  SUB2API_PAYMENT_ADMIN_KEY: 'fixture-only-not-a-key', SUB2API_PAYMENT_API_BASE_URL: 'http://127.0.0.1:9999/api/v1' }
const receipt = { code: order.coreRedemptionCode, type: 'balance', value: 5, status: 'used', used_by: 2 }
const upstream = (patch = {}) => vi.fn<typeof fetch>(async () => Response.json({ code: 0, data: { redeem_code: { ...receipt, ...patch } } }))

describe('native payment fulfillment adapter (no real upstream)', () => {
  it('generates private codes fitting the native 32-character database limit', () => {
    const codes = Array.from({ length: 100 }, () => createNativePaymentCode())
    expect(new Set(codes).size).toBe(100)
    for (const code of codes) expect(code).toMatch(/^wrp_[a-zA-Z0-9_-]{28}$/)
  })
  it('uses immutable native user and persistent code, not a shared inference key', async () => {
    const fetch = upstream()
    await grantSub2ApiPaymentCredit(order, { env, fetch })
    await grantSub2ApiPaymentCredit(order, { env, fetch })
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('http://127.0.0.1:9999/api/v1/admin/redeem-codes/create-and-redeem')
    expect(init?.redirect).toBe('error')
    expect(JSON.parse(init?.body as string)).toMatchObject({ code: receipt.code, type: 'balance', value: 5, user_id: 2 })
    expect(fetch.mock.calls[1][1]?.body).toBe(init?.body)
    expect(new Headers(init?.headers).get('idempotency-key')).toBe(receipt.code)
  })
  it('never deposits Stripe test money into a native wallet', async () => {
    const fetch = upstream()
    await expect(grantSub2ApiPaymentCredit({ ...order, environment: 'test' }, { env, fetch })).rejects.toThrow('sub2api_test_credit_forbidden')
    expect(fetch).not.toHaveBeenCalled()
  })
  it.each([
    { coreInstanceId: 'other-core' }, { coreUserId: null }, { coreUserId: 0 },
    { amountMicroUsd: Number.NaN }, { amountMicroUsd: 0 }, { coreRedemptionCode: null },
    { coreRedemptionCode: `wrp_${'a'.repeat(43)}` },
    { coreRedemptionCode: `wrp_${'a'.repeat(27)}` },
  ])('rejects unsafe target before sending: %j', async patch => {
    const fetch = upstream()
    await expect(grantSub2ApiPaymentCredit({ ...order, ...patch }, { env, fetch })).rejects.toThrow()
    expect(fetch).not.toHaveBeenCalled()
  })
  it.each(['http://example.com/api/v1', 'https://user:pass@example.com/api/v1', 'https://example.com/api/v1?token=x', 'https://example.com/wrong', 'invalid'])('rejects unsafe URL %s', async url => {
    const fetch = upstream()
    await expect(grantSub2ApiPaymentCredit(order, { env: { ...env, SUB2API_PAYMENT_API_BASE_URL: url }, fetch })).rejects.toThrow('sub2api_payment_not_configured')
    expect(fetch).not.toHaveBeenCalled()
  })
  it.each([{ used_by: 3 }, { value: 6 }, { status: 'unused' }, { type: 'subscription' }, { code: 'other' }])('rejects native replay mismatches: %j', async patch => {
    await expect(grantSub2ApiPaymentCredit(order, { env, fetch: upstream(patch) })).rejects.toThrow('sub2api_payment_receipt_mismatch')
  })
  it('does not retry a timed out call or change its code internally', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => { throw new Error('timeout') })
    await expect(grantSub2ApiPaymentCredit(order, { env, fetch })).rejects.toThrow()
    expect(fetch).toHaveBeenCalledOnce()
  })
  it('resolves a redacted HTTP replay through the durable record without issuing another grant', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ code: 0, data: { redeem_code: { ...receipt, id: 42, code: '***' } } }))
      .mockResolvedValueOnce(Response.json({ code: 0, data: { ...receipt, id: 42 } }))
    await grantSub2ApiPaymentCredit(order, { env, fetch })
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[1][0]).toBe('http://127.0.0.1:9999/api/v1/admin/redeem-codes/42')
    expect(fetch.mock.calls[1][1]?.body).toBeUndefined()
  })
  it('does not trust a replay lookup with a different code or recipient', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ code: 0, data: { redeem_code: { ...receipt, id: 42, code: '***' } } }))
      .mockResolvedValueOnce(Response.json({ code: 0, data: { ...receipt, id: 42, used_by: 9 } }))
    await expect(grantSub2ApiPaymentCredit(order, { env, fetch })).rejects.toThrow('sub2api_payment_receipt_mismatch')
  })
})
