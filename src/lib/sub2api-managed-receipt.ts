/** Native input_tokens excludes cached input, unlike WR/OpenAI prompt_tokens.
 * Output already includes reasoning; do not add reasoning a second time. */
export function readNativeUsageReceipt(items: unknown, target: {
  requestId: string; userId: number; keyId: number
}) {
  if (!Array.isArray(items)) throw new Error('managed_core_receipt_invalid')
  const matches = items.filter((row): row is Record<string, unknown> => !!row &&
    typeof row === 'object' && row.request_id === `client:${target.requestId}` &&
    row.user_id === target.userId && row.api_key_id === target.keyId)
  if (!matches.length) return null
  if (matches.length !== 1) throw new Error('managed_core_receipt_ambiguous')
  const row = matches[0]
  const integer = (value: unknown, minimum = 0): number => {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum || value > 2_147_483_647) {
      throw new Error('managed_core_receipt_invalid')
    }
    return value
  }
  if (typeof row.id !== 'number' || !Number.isSafeInteger(row.id) || row.id <= 0 ||
      typeof row.actual_cost !== 'number' || !Number.isFinite(row.actual_cost) || row.actual_cost < 0) {
    throw new Error('managed_core_receipt_invalid')
  }
  const cachedTokens = integer(row.cache_read_tokens), cacheWriteTokens = integer(row.cache_creation_tokens)
  const promptTokens = integer(integer(row.input_tokens) + cachedTokens + cacheWriteTokens)
  const completionTokens = integer(row.output_tokens)
  const nativeBillingMode = optionalEnum(row.billing_mode, ['token', 'per_request', 'image', 'video'])
  const nativeImageCount = optionalInteger(row.image_count)
  const nativeMediaType = optionalString(row.media_type, 100)
  const nativeImageSize = optionalString(row.image_size, 100)
  const nativeImageInputSize = optionalString(row.image_input_size, 100)
  const nativeImageOutputSize = optionalString(row.image_output_size, 100)
  const nativeImageSizeBreakdown = optionalIntegerMap(row.image_size_breakdown)
  return {
    nativeReceiptId: row.id, promptTokens, completionTokens, cachedTokens, cacheWriteTokens,
    nativeCostUsd: row.actual_cost.toFixed(10),
    totalTokens: integer(promptTokens + completionTokens),
    costMicroUsd: integer(Math.round(row.actual_cost * 1_000_000)),
    latencyMs: row.duration_ms == null ? null : integer(row.duration_ms),
    nativeBillingMode,
    nativeMediaType,
    nativeImageCount,
    nativeImageSize,
    nativeImageInputSize,
    nativeImageOutputSize,
    nativeImageSizeBreakdown,
  }
}

/** Image settlement needs positive output evidence, not merely a successful
 * HTTP response. Native image endpoints may bill by image, request, or tokens. */
export function readNativeImageUsageReceipt(items: unknown, target: {
  requestId: string; userId: number; keyId: number
}) {
  const receipt = readNativeUsageReceipt(items, target)
  if (!receipt) return null
  if (!receipt.nativeImageCount || receipt.nativeImageCount < 1 ||
      !['token', 'per_request', 'image'].includes(receipt.nativeBillingMode ?? '')) {
    throw new Error('managed_core_image_receipt_invalid')
  }
  return receipt
}

function optionalInteger(value: unknown) {
  if (value == null) return null
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 2_147_483_647) {
    throw new Error('managed_core_receipt_invalid')
  }
  return value
}

function optionalString(value: unknown, maximumLength: number) {
  if (value == null) return null
  if (typeof value !== 'string' || !value.trim() || value.length > maximumLength || /[\r\n]/.test(value)) {
    throw new Error('managed_core_receipt_invalid')
  }
  return value
}

function optionalEnum<const T extends string>(value: unknown, allowed: readonly T[]): T | null {
  const parsed = optionalString(value, 32)
  if (parsed == null) return null
  if (!allowed.includes(parsed as T)) throw new Error('managed_core_receipt_invalid')
  return parsed as T
}

function optionalIntegerMap(value: unknown) {
  if (value == null) return null
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('managed_core_receipt_invalid')
  const entries = Object.entries(value)
  if (entries.length > 100) throw new Error('managed_core_receipt_invalid')
  const result: Record<string, number> = {}
  for (const [key, count] of entries) {
    if (!key || key.length > 100 || /[\r\n]/.test(key) || typeof count !== 'number' ||
        !Number.isSafeInteger(count) || count < 0 || count > 2_147_483_647) {
      throw new Error('managed_core_receipt_invalid')
    }
    result[key] = count
  }
  return result
}
