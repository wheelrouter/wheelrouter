import { types as nodeUtilTypes } from 'node:util'

const MAX_ACTIVITY_RESPONSE_ENTRIES = 10_000
const MAX_ACTIVITY_TEXT_LENGTH = 512
const UTC_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export type GatewayCliActivityRow = Readonly<{
  date: string
  model: string
  provider_name: string
  requests: number
  prompt_tokens: number
  completion_tokens: number
  reasoning_tokens: number
  unknown_cost_requests: number
  unknown_byok_cost_requests: number
  usage: number | null
  byok_usage_inference: number | null
}>

export type GatewayCliActivityResponse = Readonly<{
  object: 'list'
  data: ReadonlyArray<GatewayCliActivityRow>
}>

function invalidResponse(): never {
  throw new TypeError('Invalid activity response')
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

    const descriptors = Object.getOwnPropertyDescriptors(value)
    for (const descriptor of Object.values(descriptors)) {
      if ('get' in descriptor || 'set' in descriptor) invalidResponse()
    }
    return descriptors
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

function readBoundedString(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > MAX_ACTIVITY_TEXT_LENGTH
  ) {
    invalidResponse()
  }
  return value
}

function readUtcDate(value: unknown): string {
  if (typeof value !== 'string' || !UTC_DATE_PATTERN.test(value)) {
    invalidResponse()
  }

  const [year, month, day] = value.split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, day))
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    invalidResponse()
  }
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

function readNullableNonnegativeFiniteNumber(value: unknown): number | null {
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    invalidResponse()
  }
  return value
}

function parseActivityRow(value: unknown): GatewayCliActivityRow {
  const row = readPlainObject(value)

  return Object.freeze({
    date: readUtcDate(readValue(row, 'date')),
    model: readBoundedString(readValue(row, 'model')),
    provider_name: readBoundedString(readValue(row, 'provider_name')),
    requests: readNonnegativeSafeInteger(readValue(row, 'requests')),
    prompt_tokens: readNonnegativeSafeInteger(
      readValue(row, 'prompt_tokens'),
    ),
    completion_tokens: readNonnegativeSafeInteger(
      readValue(row, 'completion_tokens'),
    ),
    reasoning_tokens: readNonnegativeSafeInteger(
      readValue(row, 'reasoning_tokens'),
    ),
    unknown_cost_requests: readNonnegativeSafeInteger(
      readValue(row, 'unknown_cost_requests'),
    ),
    unknown_byok_cost_requests: readNonnegativeSafeInteger(
      readValue(row, 'unknown_byok_cost_requests'),
    ),
    usage: readNullableNonnegativeFiniteNumber(readValue(row, 'usage')),
    byok_usage_inference: readNullableNonnegativeFiniteNumber(
      readValue(row, 'byok_usage_inference'),
    ),
  })
}

export function parseGatewayCliActivityResponse(
  input: unknown,
  limit: number,
): GatewayCliActivityResponse {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError('Activity limit must be an integer from 1 to 100')
  }

  const envelope = readPlainObject(input)
  const data = readValue(envelope, 'data')
  if (!Array.isArray(data) || nodeUtilTypes.isProxy(data)) invalidResponse()

  let descriptors: ReturnType<typeof Object.getOwnPropertyDescriptors>
  try {
    descriptors = Object.getOwnPropertyDescriptors(data)
    for (const descriptor of Object.values(descriptors)) {
      if ('get' in descriptor || 'set' in descriptor) invalidResponse()
    }
  } catch {
    return invalidResponse()
  }

  const length = descriptors.length?.value
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    length > MAX_ACTIVITY_RESPONSE_ENTRIES
  ) {
    invalidResponse()
  }

  const rows: GatewayCliActivityRow[] = []
  for (let index = 0; index < length; index += 1) {
    const descriptor = descriptors[index]
    if (!descriptor || !('value' in descriptor)) invalidResponse()
    const row = parseActivityRow(descriptor.value)
    if (rows.length < limit) rows.push(row)
  }

  return Object.freeze({
    object: 'list' as const,
    data: Object.freeze(rows),
  })
}
