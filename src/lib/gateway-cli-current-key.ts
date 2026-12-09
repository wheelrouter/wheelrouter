import { types as nodeUtilTypes } from 'node:util'

const MAX_KEY_NAME_LENGTH = 512
const MAX_TIMESTAMP_LENGTH = 64
const RFC3339_TIMESTAMP =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/

export type GatewayCliCurrentKey = Readonly<{
  object: 'key'
  name: string
  status: 'active' | 'disabled' | 'expired'
  disabled: boolean
  expires_at: string | null
  last_used_at: string | null
  can_manage_keys: boolean
  is_free_tier: boolean
  include_byok_in_limit: boolean
  model_count: number
  limit_micro_usd: number | null
  limit_remaining_micro_usd: number | null
  limit_exhausted: boolean
  limit_reset: 'daily' | 'weekly' | 'monthly'
  credits: Readonly<{ balance_micro_usd: number }>
  rate_limit: Readonly<{
    requests_per_minute: number
    remaining: number
    reset_seconds: number
  }>
  quota: Readonly<{
    daily_request_limit: number | null
    daily_requests_used: number
    daily_requests_remaining: number | null
    monthly_cost_limit_micro_usd: number | null
    monthly_cost_used_micro_usd: number | null
    monthly_cost_remaining_micro_usd: number | null
    unknown_cost_requests: number
  }>
}>

function invalidResponse(): never {
  throw new TypeError('Invalid current key response')
}

function readPlainObject(value: unknown): PropertyDescriptorMap {
  if (
    typeof value !== 'object' ||
    value === null ||
    nodeUtilTypes.isProxy(value)
  ) {
    invalidResponse()
  }

  try {
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) invalidResponse()

    for (const key of Reflect.ownKeys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key)
      if (!descriptor) invalidResponse()
      if ('get' in descriptor || 'set' in descriptor) invalidResponse()
    }
    return Object.getOwnPropertyDescriptors(value)
  } catch {
    return invalidResponse()
  }
}

function readValue(
  descriptors: PropertyDescriptorMap,
  key: string,
): unknown {
  const descriptor = descriptors[key]
  if (!descriptor || !('value' in descriptor)) invalidResponse()
  return descriptor.value
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== 'boolean') invalidResponse()
  return value
}

function readNonnegativeSafeInteger(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 0
  ) {
    invalidResponse()
  }
  return value
}

function readNullableNonnegativeSafeInteger(value: unknown): number | null {
  return value === null ? null : readNonnegativeSafeInteger(value)
}

function readName(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > MAX_KEY_NAME_LENGTH
  ) {
    invalidResponse()
  }
  return value
}

function readStatus(value: unknown): GatewayCliCurrentKey['status'] {
  if (value !== 'active' && value !== 'disabled' && value !== 'expired') {
    invalidResponse()
  }
  return value
}

function readLimitReset(value: unknown): GatewayCliCurrentKey['limit_reset'] {
  if (value !== 'daily' && value !== 'weekly' && value !== 'monthly') {
    invalidResponse()
  }
  return value
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

function readNullableTimestamp(value: unknown): string | null {
  if (value === null) return null
  if (typeof value !== 'string' || value.length > MAX_TIMESTAMP_LENGTH) {
    invalidResponse()
  }

  const match = RFC3339_TIMESTAMP.exec(value)
  if (!match) invalidResponse()
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] =
    match
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const hour = Number(hourText)
  const minute = Number(minuteText)
  const second = Number(secondText)
  const daysInMonth = [
    31,
    isLeapYear(year) ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ]
  if (
    year === 0 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth[month - 1] ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    !Number.isFinite(Date.parse(value))
  ) {
    invalidResponse()
  }
  return value
}

export function parseGatewayCliCurrentKeyResponse(
  input: unknown,
): GatewayCliCurrentKey {
  const key = readPlainObject(input)
  if (readValue(key, 'object') !== 'key') invalidResponse()

  const credits = readPlainObject(readValue(key, 'credits'))
  const rateLimit = readPlainObject(readValue(key, 'rate_limit'))
  const quota = readPlainObject(readValue(key, 'quota'))

  return Object.freeze({
    object: 'key' as const,
    name: readName(readValue(key, 'name')),
    status: readStatus(readValue(key, 'status')),
    disabled: readBoolean(readValue(key, 'disabled')),
    expires_at: readNullableTimestamp(readValue(key, 'expires_at')),
    last_used_at: readNullableTimestamp(readValue(key, 'last_used_at')),
    can_manage_keys: readBoolean(readValue(key, 'can_manage_keys')),
    is_free_tier: readBoolean(readValue(key, 'is_free_tier')),
    include_byok_in_limit: readBoolean(
      readValue(key, 'include_byok_in_limit'),
    ),
    model_count: readNonnegativeSafeInteger(readValue(key, 'model_count')),
    limit_micro_usd: readNullableNonnegativeSafeInteger(
      readValue(key, 'limit_micro_usd'),
    ),
    limit_remaining_micro_usd: readNullableNonnegativeSafeInteger(
      readValue(key, 'limit_remaining_micro_usd'),
    ),
    limit_exhausted: readBoolean(readValue(key, 'limit_exhausted')),
    limit_reset: readLimitReset(readValue(key, 'limit_reset')),
    credits: Object.freeze({
      balance_micro_usd: readNonnegativeSafeInteger(
        readValue(credits, 'balance_micro_usd'),
      ),
    }),
    rate_limit: Object.freeze({
      requests_per_minute: readNonnegativeSafeInteger(
        readValue(rateLimit, 'requests_per_minute'),
      ),
      remaining: readNonnegativeSafeInteger(
        readValue(rateLimit, 'remaining'),
      ),
      reset_seconds: readNonnegativeSafeInteger(
        readValue(rateLimit, 'reset_seconds'),
      ),
    }),
    quota: Object.freeze({
      daily_request_limit: readNullableNonnegativeSafeInteger(
        readValue(quota, 'daily_request_limit'),
      ),
      daily_requests_used: readNonnegativeSafeInteger(
        readValue(quota, 'daily_requests_used'),
      ),
      daily_requests_remaining: readNullableNonnegativeSafeInteger(
        readValue(quota, 'daily_requests_remaining'),
      ),
      monthly_cost_limit_micro_usd: readNullableNonnegativeSafeInteger(
        readValue(quota, 'monthly_cost_limit_micro_usd'),
      ),
      monthly_cost_used_micro_usd: readNullableNonnegativeSafeInteger(
        readValue(quota, 'monthly_cost_used_micro_usd'),
      ),
      monthly_cost_remaining_micro_usd: readNullableNonnegativeSafeInteger(
        readValue(quota, 'monthly_cost_remaining_micro_usd'),
      ),
      unknown_cost_requests: readNonnegativeSafeInteger(
        readValue(quota, 'unknown_cost_requests'),
      ),
    }),
  })
}
