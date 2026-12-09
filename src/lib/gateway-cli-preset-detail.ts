import { types as nodeUtilTypes } from 'node:util'

const MAX_SLUG_LENGTH = 128
const MAX_NAME_LENGTH = 256
const MAX_DESCRIPTION_LENGTH = 4_096
const MAX_VERSION_NUMBER = 1_000_000
const MAX_OBJECT_PROPERTIES = 32
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/
const SLUG_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/
const ISO_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/
const PRESET_STATUSES = ['active', 'disabled', 'archived'] as const

export type GatewayCliPresetDetailArguments = Readonly<{
  slug: string
}>

export type GatewayCliPresetDesignatedVersion = Readonly<{
  created_at: string
  updated_at: string
  version: number
}>

export type GatewayCliPresetDetail = Readonly<{
  created_at: string
  description: string | null
  designated_version: GatewayCliPresetDesignatedVersion | null
  name: string
  slug: string
  status: (typeof PRESET_STATUSES)[number]
  status_updated_at: string | null
  updated_at: string
}>

export type GatewayCliPresetDetailResponse = Readonly<{
  data: GatewayCliPresetDetail
}>

export class GatewayCliPresetDetailArgumentsError extends Error {
  override readonly name = 'GatewayCliPresetDetailArgumentsError'
  readonly code = 'invalid_arguments' as const

  constructor() {
    super('Invalid preset-detail arguments.')
  }
}

export function parseGatewayCliPresetDetailArguments(
  tokens: readonly string[],
): GatewayCliPresetDetailArguments {
  const values = readArgumentTokens(tokens)
  if (values.length !== 2 || values[0] !== '--slug') invalidArguments()

  const slug = values[1]
  if (slug === undefined || !isSafeSlug(slug)) invalidArguments()
  return Object.freeze({ slug })
}

export function buildGatewayCliPresetDetailPath(
  query: GatewayCliPresetDetailArguments,
): string {
  const descriptors = readPlainObject(query, invalidArguments)
  if (Object.keys(descriptors).length !== 1) invalidArguments()
  const slug = readValue(descriptors, 'slug', invalidArguments)
  if (!isSafeSlug(slug)) invalidArguments()
  return `/presets/${encodeURIComponent(slug)}`
}

export function parseGatewayCliPresetDetailResponse(
  input: unknown,
): GatewayCliPresetDetailResponse {
  const envelope = readPlainObject(input, invalidResponse)
  const data = readPlainObject(readValue(envelope, 'data', invalidResponse), invalidResponse)
  const designatedVersionValue = readValue(
    data,
    'designated_version',
    invalidResponse,
  )

  const preset = Object.freeze({
    created_at: readTimestamp(readValue(data, 'created_at', invalidResponse)),
    description: readNullableText(
      readValue(data, 'description', invalidResponse),
      MAX_DESCRIPTION_LENGTH,
    ),
    designated_version:
      designatedVersionValue === null
        ? null
        : readDesignatedVersion(designatedVersionValue),
    name: readText(readValue(data, 'name', invalidResponse), MAX_NAME_LENGTH),
    slug: readSlug(readValue(data, 'slug', invalidResponse)),
    status: readStatus(readValue(data, 'status', invalidResponse)),
    status_updated_at: readNullableTimestamp(
      readValue(data, 'status_updated_at', invalidResponse),
    ),
    updated_at: readTimestamp(readValue(data, 'updated_at', invalidResponse)),
  })

  return Object.freeze({ data: preset })
}

function readDesignatedVersion(
  value: unknown,
): GatewayCliPresetDesignatedVersion {
  const version = readPlainObject(value, invalidResponse)
  return Object.freeze({
    created_at: readTimestamp(
      readValue(version, 'created_at', invalidResponse),
    ),
    updated_at: readTimestamp(
      readValue(version, 'updated_at', invalidResponse),
    ),
    version: readVersionNumber(
      readValue(version, 'version', invalidResponse),
    ),
  })
}

function readArgumentTokens(tokens: readonly string[]): readonly string[] {
  if (!Array.isArray(tokens) || nodeUtilTypes.isProxy(tokens)) invalidArguments()

  try {
    const descriptors = Object.getOwnPropertyDescriptors(tokens)
    rejectAccessorsAndSymbols(tokens, invalidArguments)
    const length = Object.getOwnPropertyDescriptor(tokens, 'length')?.value
    if (length !== 2) invalidArguments()

    const values: string[] = []
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index]
      if (!descriptor || !('value' in descriptor)) invalidArguments()
      if (typeof descriptor.value !== 'string') invalidArguments()
      values.push(descriptor.value)
    }
    return values
  } catch {
    return invalidArguments()
  }
}

function readPlainObject(
  value: unknown,
  fail: () => never,
): PropertyDescriptorMap {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    nodeUtilTypes.isProxy(value)
  ) {
    fail()
  }

  try {
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) fail()
    rejectAccessorsAndSymbols(value, fail)
    const descriptors = Object.getOwnPropertyDescriptors(value)
    if (Object.keys(descriptors).length > MAX_OBJECT_PROPERTIES) fail()
    return descriptors
  } catch {
    return fail()
  }
}

function rejectAccessorsAndSymbols(value: object, fail: () => never): void {
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || key.length > 128) fail()
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || 'get' in descriptor || 'set' in descriptor) fail()
  }
}

function readValue(
  descriptors: PropertyDescriptorMap,
  key: string,
  fail: () => never,
): unknown {
  const descriptor = descriptors[key]
  if (!descriptor || !('value' in descriptor)) fail()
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

function readNullableText(value: unknown, maximumLength: number): string | null {
  return value === null ? null : readText(value, maximumLength)
}

function readSlug(value: unknown): string {
  if (!isSafeSlug(value)) invalidResponse()
  return value
}

function isSafeSlug(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_SLUG_LENGTH &&
    !CONTROL_CHARACTER_PATTERN.test(value) &&
    SLUG_PATTERN.test(value)
  )
}

function readStatus(value: unknown): GatewayCliPresetDetail['status'] {
  if (
    typeof value !== 'string' ||
    !PRESET_STATUSES.includes(value as (typeof PRESET_STATUSES)[number])
  ) {
    invalidResponse()
  }
  return value as GatewayCliPresetDetail['status']
}

function readVersionNumber(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > MAX_VERSION_NUMBER
  ) {
    invalidResponse()
  }
  return value
}

function readNullableTimestamp(value: unknown): string | null {
  return value === null ? null : readTimestamp(value)
}

function readTimestamp(value: unknown): string {
  if (typeof value !== 'string' || value.length > 64) invalidResponse()
  const match = ISO_TIMESTAMP_PATTERN.exec(value)
  if (!match || !Number.isFinite(Date.parse(value))) invalidResponse()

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
    year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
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
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > (daysInMonth[month - 1] ?? 0) ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    invalidResponse()
  }
  return value
}

function invalidArguments(): never {
  throw new GatewayCliPresetDetailArgumentsError()
}

function invalidResponse(): never {
  throw new TypeError('Invalid preset detail response.')
}
