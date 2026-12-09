import { types as nodeUtilTypes } from 'node:util'

const MAX_WORKSPACES_RESPONSE_ENTRIES = 100
const MAX_ID_LENGTH = 200
const MAX_NAME_LENGTH = 100
const MAX_SLUG_LENGTH = 50
const MAX_DESCRIPTION_LENGTH = 500
const MAX_MODEL_LENGTH = 200
const WORKSPACE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/

export type GatewayCliWorkspace = Readonly<{
  created_at: string
  default_image_model: string | null
  default_provider_sort: 'price' | 'throughput' | 'latency' | 'exacto' | null
  default_text_model: string | null
  description: string | null
  id: string
  name: string
  slug: string
  updated_at: string | null
}>

export type GatewayCliWorkspacesResponse = Readonly<{
  data: ReadonlyArray<GatewayCliWorkspace>
  has_more: boolean
  limit: number
  offset: number
  total_count: number
}>

export function parseGatewayCliWorkspacesResponse(
  input: unknown,
  requestedLimit: number,
): GatewayCliWorkspacesResponse {
  if (
    !Number.isSafeInteger(requestedLimit) ||
    requestedLimit < 1 ||
    requestedLimit > 100
  ) {
    throw new RangeError('Workspaces limit must be an integer from 1 to 100')
  }

  const envelope = readPlainObject(input)
  const limit = readSafeInteger(readValue(envelope, 'limit'), 1, 100)
  if (limit !== requestedLimit) invalidResponse()
  const offset = readSafeInteger(readValue(envelope, 'offset'), 0, 10_000)
  const totalCount = readSafeInteger(
    readValue(envelope, 'total_count'),
    0,
    Number.MAX_SAFE_INTEGER,
  )
  const hasMore = readValue(envelope, 'has_more')
  if (typeof hasMore !== 'boolean') invalidResponse()

  const rows = readArray(readValue(envelope, 'data'))
  if (rows.length > limit) invalidResponse()
  const data = Object.freeze(rows.map(parseWorkspace))
  if (hasMore !== offset + data.length < totalCount) invalidResponse()

  return Object.freeze({
    data,
    has_more: hasMore,
    limit,
    offset,
    total_count: totalCount,
  })
}

function parseWorkspace(value: unknown): GatewayCliWorkspace {
  const row = readPlainObject(value)
  return Object.freeze({
    created_at: readIsoTimestamp(readValue(row, 'created_at')),
    default_image_model: readNullableString(
      readValue(row, 'default_image_model'),
      MAX_MODEL_LENGTH,
    ),
    default_provider_sort: readProviderSort(
      readValue(row, 'default_provider_sort'),
    ),
    default_text_model: readNullableString(
      readValue(row, 'default_text_model'),
      MAX_MODEL_LENGTH,
    ),
    description: readNullableString(
      readValue(row, 'description'),
      MAX_DESCRIPTION_LENGTH,
    ),
    id: readString(readValue(row, 'id'), MAX_ID_LENGTH),
    name: readString(readValue(row, 'name'), MAX_NAME_LENGTH),
    slug: readSlug(readValue(row, 'slug')),
    updated_at: readNullableIsoTimestamp(readValue(row, 'updated_at')),
  })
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
    const descriptors: Record<string, PropertyDescriptor> =
      Object.getOwnPropertyDescriptors(value)
    for (const descriptor of Object.values(descriptors)) {
      if ('get' in descriptor || 'set' in descriptor) invalidResponse()
    }
    const length = descriptors.length?.value
    if (
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > MAX_WORKSPACES_RESPONSE_ENTRIES
    ) {
      invalidResponse()
    }
    const rows: unknown[] = []
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index]
      if (!descriptor || !('value' in descriptor)) invalidResponse()
      rows.push(descriptor.value)
    }
    return rows
  } catch {
    return invalidResponse()
  }
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key]
  if (!descriptor || !('value' in descriptor)) invalidResponse()
  return descriptor.value
}

function readString(value: unknown, maximum: number): string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > maximum
  ) {
    invalidResponse()
  }
  return value
}

function readNullableString(value: unknown, maximum: number): string | null {
  if (value === null) return null
  if (typeof value !== 'string' || value.length > maximum) invalidResponse()
  return value
}

function readSlug(value: unknown): string {
  const slug = readString(value, MAX_SLUG_LENGTH)
  if (!WORKSPACE_SLUG_PATTERN.test(slug)) invalidResponse()
  return slug
}

function readProviderSort(
  value: unknown,
): GatewayCliWorkspace['default_provider_sort'] {
  if (value === null) return null
  if (
    value !== 'price' &&
    value !== 'throughput' &&
    value !== 'latency' &&
    value !== 'exacto'
  ) {
    invalidResponse()
  }
  return value
}

function readIsoTimestamp(value: unknown): string {
  const timestamp = readString(value, 40)
  if (
    !ISO_TIMESTAMP_PATTERN.test(timestamp) ||
    !Number.isFinite(Date.parse(timestamp))
  ) {
    invalidResponse()
  }
  return timestamp
}

function readNullableIsoTimestamp(value: unknown): string | null {
  return value === null ? null : readIsoTimestamp(value)
}

function readSafeInteger(value: unknown, minimum: number, maximum: number) {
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

function invalidResponse(): never {
  throw new TypeError('Invalid workspaces response')
}
