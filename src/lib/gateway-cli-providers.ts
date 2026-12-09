import { types as nodeUtilTypes } from 'node:util'

const MAX_PROVIDER_RESPONSE_ENTRIES = 10_000
const MAX_PROVIDER_TEXT_LENGTH = 512
const MAX_PROVIDER_LOCATIONS = 100
const LOCATION_PATTERN = /^(?:[A-Z]{2}|Global)$/

export type GatewayCliProvider = Readonly<{
  slug: string
  name: string
  datacenters: ReadonlyArray<string>
  headquarters: string
  data_policy: 'standard' | 'configurable' | 'zero-data-retention'
  model_count: number
  may_log_prompts: boolean
  may_train_on_data: boolean
  runtime_ready: null
}>

export type GatewayCliProvidersResponse = Readonly<{
  object: 'list'
  data: ReadonlyArray<GatewayCliProvider>
}>

function invalidResponse(): never {
  throw new TypeError('Invalid providers response')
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
    value.length > MAX_PROVIDER_TEXT_LENGTH
  ) {
    invalidResponse()
  }
  return value
}

function readLocation(value: unknown): string {
  if (typeof value !== 'string' || !LOCATION_PATTERN.test(value)) {
    invalidResponse()
  }
  return value
}

function readLocations(value: unknown): ReadonlyArray<string> {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse()

  let descriptors: ReturnType<typeof Object.getOwnPropertyDescriptors>
  try {
    descriptors = Object.getOwnPropertyDescriptors(value)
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
    length > MAX_PROVIDER_LOCATIONS
  ) {
    invalidResponse()
  }

  const locations: string[] = []
  for (let index = 0; index < length; index += 1) {
    const descriptor = descriptors[index]
    if (!descriptor || !('value' in descriptor)) invalidResponse()
    locations.push(readLocation(descriptor.value))
  }
  return Object.freeze(locations)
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

function readDataPolicy(
  value: unknown,
): GatewayCliProvider['data_policy'] {
  if (
    value !== 'standard' &&
    value !== 'configurable' &&
    value !== 'zero-data-retention'
  ) {
    invalidResponse()
  }
  return value
}

function parseProvider(value: unknown): GatewayCliProvider {
  const provider = readPlainObject(value)

  return Object.freeze({
    slug: readBoundedString(readValue(provider, 'slug')),
    name: readBoundedString(readValue(provider, 'name')),
    datacenters: readLocations(readValue(provider, 'datacenters')),
    headquarters: readLocation(readValue(provider, 'headquarters')),
    data_policy: readDataPolicy(readValue(provider, 'data_policy')),
    model_count: readNonnegativeSafeInteger(
      readValue(provider, 'model_count'),
    ),
    may_log_prompts: readBoolean(readValue(provider, 'may_log_prompts')),
    may_train_on_data: readBoolean(
      readValue(provider, 'may_train_on_data'),
    ),
    runtime_ready: null,
  })
}

export function parseGatewayCliProvidersResponse(
  input: unknown,
  limit: number,
): GatewayCliProvidersResponse {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError('Provider limit must be an integer from 1 to 100')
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
    length > MAX_PROVIDER_RESPONSE_ENTRIES
  ) {
    invalidResponse()
  }

  const providers: GatewayCliProvider[] = []
  for (let index = 0; index < length; index += 1) {
    const descriptor = descriptors[index]
    if (!descriptor || !('value' in descriptor)) invalidResponse()
    const provider = parseProvider(descriptor.value)
    if (providers.length < limit) providers.push(provider)
  }

  return Object.freeze({
    object: 'list' as const,
    data: Object.freeze(providers),
  })
}
