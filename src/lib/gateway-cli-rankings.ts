import { types as nodeUtilTypes } from 'node:util'

const MAX_RANKINGS_RESPONSE_ENTRIES = 3_030
const MAX_MODEL_TEXT_LENGTH = 512
const MAX_META_TEXT_LENGTH = 2_048
const UTC_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const NONNEGATIVE_INTEGER_STRING_PATTERN = /^(?:0|[1-9]\d*)$/

export type GatewayCliRankingRow = Readonly<{
  date: string
  model_permaslug: string
  total_tokens: string
}>

export type GatewayCliRankingsMeta = Readonly<{
  as_of: string
  citation: string
  end_date: string
  source: string
  start_date: string
  version: string
}>

export type GatewayCliRankingsResponse = Readonly<{
  object: 'list'
  data: ReadonlyArray<GatewayCliRankingRow>
  meta: GatewayCliRankingsMeta
}>

function invalidResponse(): never {
  throw new TypeError('Invalid rankings response')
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

function readArray(value: unknown): unknown[] {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse()

  try {
    const descriptors = Object.getOwnPropertyDescriptors(value)
    for (const descriptor of Object.values(descriptors)) {
      if ('get' in descriptor || 'set' in descriptor) invalidResponse()
    }
    return value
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

function readBoundedString(value: unknown, maximum: number): string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > maximum
  ) {
    invalidResponse()
  }
  return value
}

function readUtcDate(value: unknown): string {
  if (typeof value !== 'string') invalidResponse()
  const match = UTC_DATE_PATTERN.exec(value)
  if (!match) invalidResponse()

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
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

function readIsoTimestamp(value: unknown): string {
  const timestamp = readBoundedString(value, MAX_META_TEXT_LENGTH)
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(timestamp) ||
    !Number.isFinite(Date.parse(timestamp))
  ) {
    invalidResponse()
  }
  return timestamp
}

function parseRankingRow(value: unknown): GatewayCliRankingRow {
  const row = readPlainObject(value)
  const totalTokens = readValue(row, 'total_tokens')
  if (
    typeof totalTokens !== 'string' ||
    !NONNEGATIVE_INTEGER_STRING_PATTERN.test(totalTokens)
  ) {
    invalidResponse()
  }

  return Object.freeze({
    date: readUtcDate(readValue(row, 'date')),
    model_permaslug: readBoundedString(
      readValue(row, 'model_permaslug'),
      MAX_MODEL_TEXT_LENGTH,
    ),
    total_tokens: totalTokens,
  })
}

function parseMeta(value: unknown): GatewayCliRankingsMeta {
  const meta = readPlainObject(value)
  const startDate = readUtcDate(readValue(meta, 'start_date'))
  const endDate = readUtcDate(readValue(meta, 'end_date'))
  if (startDate > endDate) invalidResponse()

  return Object.freeze({
    as_of: readIsoTimestamp(readValue(meta, 'as_of')),
    citation: readBoundedString(
      readValue(meta, 'citation'),
      MAX_META_TEXT_LENGTH,
    ),
    end_date: endDate,
    source: readBoundedString(readValue(meta, 'source'), MAX_META_TEXT_LENGTH),
    start_date: startDate,
    version: readBoundedString(readValue(meta, 'version'), MAX_META_TEXT_LENGTH),
  })
}

export function parseGatewayCliRankingsResponse(
  input: unknown,
  limit: number,
): GatewayCliRankingsResponse {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError('Rankings limit must be an integer from 1 to 100')
  }

  const envelope = readPlainObject(input)
  const meta = parseMeta(readValue(envelope, 'meta'))
  const data = readArray(readValue(envelope, 'data'))
  const descriptors = Object.getOwnPropertyDescriptors(data)
  const length = data.length
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    length > MAX_RANKINGS_RESPONSE_ENTRIES
  ) {
    invalidResponse()
  }

  const perDayCounts = new Map<string, number>()
  const rows: GatewayCliRankingRow[] = []
  for (let index = 0; index < length; index += 1) {
    const descriptor = descriptors[index]
    if (!descriptor || !('value' in descriptor)) invalidResponse()
    const row = parseRankingRow(descriptor.value)
    if (row.date < meta.start_date || row.date > meta.end_date) invalidResponse()

    const count = (perDayCounts.get(row.date) ?? 0) + 1
    if (count > limit + 1) invalidResponse()
    perDayCounts.set(row.date, count)
    rows.push(row)
  }

  return Object.freeze({
    object: 'list' as const,
    data: Object.freeze(rows),
    meta,
  })
}
