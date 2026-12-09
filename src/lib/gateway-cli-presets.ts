import { types as nodeUtilTypes } from 'node:util'

const DEFAULT_LIMIT = 50
const MAX_LIMIT = 100
const MAX_OFFSET = 100_000
const MAX_QUERY_LENGTH = 100
const MAX_ID_LENGTH = 160
const MAX_SLUG_LENGTH = 128
const MAX_NAME_LENGTH = 200
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/
const SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
const ISO_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/
const PRESET_STATUSES = ['active', 'disabled', 'archived'] as const

export type GatewayCliPresetStatus = (typeof PRESET_STATUSES)[number]

export type GatewayCliPresetsQuery = Readonly<{
  limit: number
  offset: number
  query?: string
  status?: GatewayCliPresetStatus
}>

export type GatewayCliPreset = Readonly<{
  created_at: string
  id: string
  name: string
  slug: string
  status: GatewayCliPresetStatus
  status_updated_at: string | null
  updated_at: string
}>

export type GatewayCliPresetsResponse = Readonly<{
  data: ReadonlyArray<GatewayCliPreset>
  total_count: number
}>

export class GatewayCliPresetsQueryError extends Error {
  override readonly name = 'GatewayCliPresetsQueryError'
  readonly code = 'invalid_arguments' as const

  constructor() {
    super('Invalid presets arguments.')
  }
}

export function parseGatewayCliPresetsQuery(
  tokens: readonly string[],
): GatewayCliPresetsQuery {
  let limit = DEFAULT_LIMIT
  let offset = 0
  let query: string | undefined
  let status: GatewayCliPresetStatus | undefined
  const seen = new Set<string>()

  for (let index = 0; index < tokens.length; index += 2) {
    const flag = tokens[index]
    const value = tokens[index + 1]
    if (
      value === undefined ||
      flag === undefined ||
      seen.has(flag) ||
      CONTROL_CHARACTER_PATTERN.test(flag) ||
      CONTROL_CHARACTER_PATTERN.test(value)
    ) {
      invalidArguments()
    }
    seen.add(flag)

    if (flag === '--limit') {
      limit = readInteger(value, 1, MAX_LIMIT)
      continue
    }
    if (flag === '--offset') {
      offset = readInteger(value, 0, MAX_OFFSET)
      continue
    }
    if (flag === '--status') {
      status = readStatus(value)
      continue
    }
    if (flag === '--query') {
      query = readQuery(value)
      continue
    }
    invalidArguments()
  }

  return Object.freeze({
    limit,
    offset,
    ...(query === undefined ? {} : { query }),
    ...(status === undefined ? {} : { status }),
  })
}

export function buildGatewayCliPresetsPath(query: GatewayCliPresetsQuery): string {
  assertQuery(query)
  const search = new URLSearchParams()
  search.set('limit', String(query.limit))
  search.set('offset', String(query.offset))
  if (query.status !== undefined) search.set('status', query.status)
  if (query.query !== undefined) search.set('q', query.query)
  return `/presets?${search.toString()}`
}

export function parseGatewayCliPresetsResponse(
  input: unknown,
  query: GatewayCliPresetsQuery,
): GatewayCliPresetsResponse {
  assertQuery(query)
  const envelope = readPlainObject(input)
  const data = readPresetArray(readValue(envelope, 'data'), query.limit)
  const totalCount = readSafeInteger(readValue(envelope, 'total_count'), 0, Number.MAX_SAFE_INTEGER)

  if (data.length > totalCount) invalidResponse()
  if (data.length > 0 && query.offset + data.length > totalCount) invalidResponse()
  if (data.length < query.limit && query.offset < totalCount && query.offset + data.length < totalCount) {
    invalidResponse()
  }

  return Object.freeze({ data, total_count: totalCount })
}

function assertQuery(query: GatewayCliPresetsQuery): void {
  if (
    typeof query !== 'object' ||
    query === null ||
    nodeUtilTypes.isProxy(query) ||
    !Number.isSafeInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > MAX_LIMIT ||
    !Number.isSafeInteger(query.offset) ||
    query.offset < 0 ||
    query.offset > MAX_OFFSET ||
    (query.status !== undefined && !PRESET_STATUSES.includes(query.status)) ||
    (query.query !== undefined && readQuery(query.query) !== query.query)
  ) {
    invalidArguments()
  }
}

function readPresetArray(value: unknown, maximumLength: number): ReadonlyArray<GatewayCliPreset> {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse()

  try {
    const descriptors = Object.getOwnPropertyDescriptors(value)
    rejectAccessors(Object.values(descriptors))
    const length = Object.getOwnPropertyDescriptor(value, 'length')?.value
    if (
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > maximumLength
    ) {
      invalidResponse()
    }

    const presets: GatewayCliPreset[] = []
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index]
      if (!descriptor || !('value' in descriptor)) invalidResponse()
      presets.push(readPreset(descriptor.value))
    }
    return Object.freeze(presets)
  } catch {
    return invalidResponse()
  }
}

function readPreset(value: unknown): GatewayCliPreset {
  const preset = readPlainObject(value)
  return Object.freeze({
    created_at: readTimestamp(readValue(preset, 'created_at')),
    id: readPatternText(readValue(preset, 'id'), MAX_ID_LENGTH, ID_PATTERN),
    name: readText(readValue(preset, 'name'), MAX_NAME_LENGTH),
    slug: readPatternText(readValue(preset, 'slug'), MAX_SLUG_LENGTH, SLUG_PATTERN),
    status: readEnum(readValue(preset, 'status'), PRESET_STATUSES),
    status_updated_at: readNullableTimestamp(readValue(preset, 'status_updated_at')),
    updated_at: readTimestamp(readValue(preset, 'updated_at')),
  })
}

function readPlainObject(value: unknown): PropertyDescriptorMap {
  if (typeof value !== 'object' || value === null || nodeUtilTypes.isProxy(value)) {
    invalidResponse()
  }

  try {
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) invalidResponse()
    const descriptors = Object.getOwnPropertyDescriptors(value)
    rejectAccessors(Object.values(descriptors))
    return descriptors
  } catch {
    return invalidResponse()
  }
}

function rejectAccessors(descriptors: readonly PropertyDescriptor[]): void {
  for (const descriptor of descriptors) {
    if ('get' in descriptor || 'set' in descriptor) invalidResponse()
  }
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key]
  if (!descriptor || !('value' in descriptor)) invalidResponse()
  return descriptor.value
}

function readText(value: unknown, maximumLength: number): string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > maximumLength ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidResponse()
  }
  return value
}

function readPatternText(value: unknown, maximumLength: number, pattern: RegExp): string {
  const text = readText(value, maximumLength)
  if (!pattern.test(text)) invalidResponse()
  return text
}

function readTimestamp(value: unknown): string {
  const timestamp = readText(value, 64)
  const match = ISO_TIMESTAMP_PATTERN.exec(timestamp)
  if (!match || !isValidTimestamp(match)) invalidResponse()
  return timestamp
}

function readNullableTimestamp(value: unknown): string | null {
  return value === null ? null : readTimestamp(value)
}

function isValidTimestamp(match: RegExpExecArray): boolean {
  const [, year, month, day, hour, minute, second, , zone] = match
  const monthNumber = Number(month)
  const dayNumber = Number(day)
  const hourNumber = Number(hour)
  const minuteNumber = Number(minute)
  const secondNumber = Number(second)
  if (
    monthNumber < 1 ||
    monthNumber > 12 ||
    dayNumber < 1 ||
    dayNumber > new Date(Date.UTC(Number(year), monthNumber, 0)).getUTCDate() ||
    hourNumber > 23 ||
    minuteNumber > 59 ||
    secondNumber > 59
  ) {
    return false
  }
  if (zone !== 'Z') {
    const zoneHour = Number(zone.slice(1, 3))
    const zoneMinute = Number(zone.slice(4, 6))
    if (zoneHour > 23 || zoneMinute > 59) return false
  }
  return Number.isFinite(Date.parse(match[0]))
}

function readEnum<const T extends readonly string[]>(value: unknown, allowed: T): T[number] {
  if (typeof value !== 'string' || !allowed.includes(value)) invalidResponse()
  return value as T[number]
}

function readSafeInteger(value: unknown, minimum: number, maximum: number): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    invalidResponse()
  }
  return value
}

function readInteger(value: string, minimum: number, maximum: number): number {
  if (!/^\d+$/.test(value)) invalidArguments()
  const integer = Number(value)
  if (
    !Number.isSafeInteger(integer) ||
    integer < minimum ||
    integer > maximum ||
    String(integer) !== value
  ) {
    invalidArguments()
  }
  return integer
}

function readStatus(value: string): GatewayCliPresetStatus {
  if (!PRESET_STATUSES.includes(value as GatewayCliPresetStatus)) invalidArguments()
  return value as GatewayCliPresetStatus
}

function readQuery(value: string): string {
  if (
    value.length === 0 ||
    value.length > MAX_QUERY_LENGTH ||
    value.trim() !== value ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidArguments()
  }
  return value
}

function invalidArguments(): never {
  throw new GatewayCliPresetsQueryError()
}

function invalidResponse(): never {
  throw new TypeError('Invalid presets response')
}
