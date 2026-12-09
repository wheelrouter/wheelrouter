import { expect, it } from 'vitest'
import { readNativeImageUsageReceipt, readNativeUsageReceipt } from './sub2api-managed-receipt'

const target = { requestId: 'request-1', userId: 2, keyId: 3 }
const row = { id: 10, request_id: 'client:request-1', user_id: 2, api_key_id: 3,
  input_tokens: 10, output_tokens: 5, cache_read_tokens: 6, cache_creation_tokens: 4,
  actual_cost: 0.000005, duration_ms: 35 }

it('maps uncached native input to inclusive WR input, without double-counting cached/reasoning tokens', () => {
  expect(readNativeUsageReceipt([row], target)).toEqual({ nativeReceiptId: 10, promptTokens: 20,
    completionTokens: 5, cachedTokens: 6, cacheWriteTokens: 4, totalTokens: 25,
    costMicroUsd: 5, nativeCostUsd: '0.0000050000', latencyMs: 35,
    nativeBillingMode: null, nativeMediaType: null, nativeImageCount: null,
    nativeImageSize: null, nativeImageInputSize: null, nativeImageOutputSize: null,
    nativeImageSizeBreakdown: null })
})
it.each([{ user_id: 9 }, { api_key_id: 9 }, { request_id: 'client:another' }])('does not attribute another request: %j', patch => {
  expect(readNativeUsageReceipt([{ ...row, ...patch }], target)).toBeNull()
})
it.each([{ actual_cost: null }, { actual_cost: '0.01' }, { actual_cost: -1 }, { actual_cost: Infinity },
  { input_tokens: null }, { output_tokens: 0.1 }, { cache_read_tokens: -1 }, { cache_creation_tokens: undefined },
  { id: 0 }, { input_tokens: 2_147_483_647 }, { duration_ms: -1 }])('rejects malformed evidence rather than coercing it to free usage: %j', patch => {
  expect(() => readNativeUsageReceipt([{ ...row, ...patch }], target)).toThrow('managed_core_receipt_invalid')
})
it('rejects duplicate matching receipts and malformed lists', () => {
  expect(() => readNativeUsageReceipt([row, row], target)).toThrow('managed_core_receipt_ambiguous')
  expect(() => readNativeUsageReceipt(null, target)).toThrow('managed_core_receipt_invalid')
})
it('retains genuine zero cost', () => {
  expect(readNativeUsageReceipt([{ ...row, actual_cost: 0 }], target)?.costMicroUsd).toBe(0)
})
it('retains fractions of a micro-dollar so totals round once, not once per request', () => {
  const receipt = readNativeUsageReceipt([{ ...row, actual_cost: 0.00000555 }], target)!
  expect(receipt.costMicroUsd).toBe(6)
  expect(receipt.nativeCostUsd).toBe('0.0000055500')
  expect(Math.round(Number(receipt.nativeCostUsd) * 4 * 1_000_000)).toBe(22)
})

it('preserves exact image billing evidence for a managed media projection', () => {
  const receipt = readNativeImageUsageReceipt([{ ...row, input_tokens: 0, output_tokens: 0,
    cache_read_tokens: 0, cache_creation_tokens: 0, billing_mode: 'image', image_count: 2,
    image_size: '1024x1024', image_input_size: '512x512', image_output_size: '1024x1024',
    image_size_breakdown: { '1024x1024': 2 }, media_type: 'image/png' }], target)
  expect(receipt).toMatchObject({ nativeBillingMode: 'image', nativeImageCount: 2,
    nativeImageSize: '1024x1024', nativeImageInputSize: '512x512',
    nativeImageOutputSize: '1024x1024', nativeImageSizeBreakdown: { '1024x1024': 2 },
    nativeMediaType: 'image/png', totalTokens: 0 })
})

it.each([
  { billing_mode: 'image', image_count: 0 },
  { billing_mode: 'video', image_count: 1 },
  { billing_mode: null, image_count: 1 },
])('rejects incomplete or contradictory image evidence: %j', patch => {
  expect(() => readNativeImageUsageReceipt([{ ...row, ...patch }], target))
    .toThrow('managed_core_image_receipt_invalid')
})

it.each([
  { billing_mode: 'credits' },
  { image_count: -1 },
  { media_type: 'image/png\nsecret' },
  { image_size_breakdown: [] },
  { image_size_breakdown: { bad: 0.5 } },
])('rejects malformed media fields: %j', patch => {
  expect(() => readNativeUsageReceipt([{ ...row, ...patch }], target))
    .toThrow('managed_core_receipt_invalid')
})
