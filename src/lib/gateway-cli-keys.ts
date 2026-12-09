import { types as nodeUtilTypes } from 'node:util'

const MAX_KEYS_RESPONSE_ENTRIES = 10_000
const MAX_KEY_TEXT_LENGTH = 512

export type GatewayCliKey = Readonly<{
  hash: string
  name: string
  status: 'active' | 'disabled' | 'expired'
  disabled: boolean
  expires_at: string | null
  is_management_key: boolean
}>

export type GatewayCliKeysResponse = Readonly<{
  object: 'list'
  data: ReadonlyArray<GatewayCliKey>
  total: number
  has_more: boolean
  limit: number
  offset: number
}>

function invalidResponse(): never {
  throw new TypeError('Invalid keys response')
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
    value.length > MAX_KEY_TEXT_LENGTH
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

function readBoolean(value: unknown): boolean {
  if (typeof value !== 'boolean') invalidResponse()
  return value
}

function readExpiration(value: unknown): string | null {
  if (value === null) return null
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > 64 ||
    !/^\d{4}-\d{2}-\d{2}T/.test(value) ||
    !Number.isFinite(Date.parse(value))
  ) {
    invalidResponse()
  }
  return value
}

function parseKey(value: unknown): GatewayCliKey {
  const descriptors = readPlainObject(value)
  const status = readValue(descriptors, 'status')
  if (status !== 'active' && status !== 'disabled' && status !== 'expired') {
    invalidResponse()
  }

  return Object.freeze({
    hash: readBoundedString(readValue(descriptors, 'hash')),
    name: readBoundedString(readValue(descriptors, 'name')),
    status,
    disabled: readBoolean(readValue(descriptors, 'disabled')),
    expires_at: readExpiration(readValue(descriptors, 'expires_at')),
    is_management_key: readBoolean(
      readValue(descriptors, 'is_management_key'),
    ),
  })
}

export function parseGatewayCliKeysResponse(
  input: unknown,
  limit: number,
): GatewayCliKeysResponse {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError('Key limit must be an integer from 1 to 100')
  }

  const envelope = readPlainObject(input)
  const objectDescriptor = envelope.object
  if (objectDescriptor && objectDescriptor.value !== 'list') invalidResponse()

  const data = readValue(envelope, 'data')
  if (!Array.isArray(data) || nodeUtilTypes.isProxy(data)) invalidResponse()

  let arrayDescriptors: ReturnType<typeof Object.getOwnPropertyDescriptors>
  try {
    arrayDescriptors = Object.getOwnPropertyDescriptors(data)
  } catch {
    return invalidResponse()
  }
  for (const descriptor of Object.values(arrayDescriptors)) {
    if ('get' in descriptor || 'set' in descriptor) invalidResponse()
  }

  const length = arrayDescriptors.length?.value
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    length > MAX_KEYS_RESPONSE_ENTRIES
  ) {
    invalidResponse()
  }

  const keys: GatewayCliKey[] = []
  for (let index = 0; index < length; index += 1) {
    const descriptor = arrayDescriptors[index]
    if (!descriptor || !('value' in descriptor)) invalidResponse()
    const key = parseKey(descriptor.value)
    if (keys.length < limit) keys.push(key)
  }

  const total = readNonnegativeSafeInteger(readValue(envelope, 'total'))
  const hasMore = readBoolean(readValue(envelope, 'has_more'))
  const responseLimit = readNonnegativeSafeInteger(readValue(envelope, 'limit'))
  const offset = readNonnegativeSafeInteger(readValue(envelope, 'offset'))
  if (responseLimit < 1 || responseLimit > 100) invalidResponse()

  return Object.freeze({
    object: 'list' as const,
    data: Object.freeze(keys),
    total,
    has_more: hasMore || length > limit,
    limit,
    offset,
  })
}
