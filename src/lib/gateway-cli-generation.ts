import { types as nodeUtilTypes } from 'node:util'

const MAX_GENERATION_TEXT_LENGTH = 512

export type GatewayCliGeneration = Readonly<{
  id: string
  created_at: string
  model: string
  provider_name: string | null
  total_cost_micro_usd: number | null
  tokens_prompt: number | null
  tokens_completion: number | null
  streamed: boolean | null
  cancelled: boolean | null
  is_byok: boolean | null
  finish_reason: string | null
}>

export type GatewayCliGenerationResponse = Readonly<{
  data: GatewayCliGeneration
}>

function invalidResponse(): never {
  throw new TypeError('Invalid generation response')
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
    value.length > MAX_GENERATION_TEXT_LENGTH
  ) {
    invalidResponse()
  }
  return value
}

function readNullableBoundedString(value: unknown): string | null {
  return value === null ? null : readBoundedString(value)
}

function readNullableNonnegativeSafeInteger(value: unknown): number | null {
  if (value === null) return null
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 0
  ) {
    invalidResponse()
  }
  return value
}

function readNullableBoolean(value: unknown): boolean | null {
  if (value === null || typeof value === 'boolean') return value
  return invalidResponse()
}

export function parseGatewayCliGenerationResponse(
  input: unknown,
): GatewayCliGenerationResponse {
  const envelope = readPlainObject(input)
  if (!Object.prototype.hasOwnProperty.call(envelope, 'data')) {
    invalidResponse()
  }

  const data = readPlainObject(readValue(envelope, 'data'))
  const generation = Object.freeze({
    id: readBoundedString(readValue(data, 'id')),
    created_at: readBoundedString(readValue(data, 'created_at')),
    model: readBoundedString(readValue(data, 'model')),
    provider_name: readNullableBoundedString(
      readValue(data, 'provider_name'),
    ),
    total_cost_micro_usd: readNullableNonnegativeSafeInteger(
      readValue(data, 'total_cost_micro_usd'),
    ),
    tokens_prompt: readNullableNonnegativeSafeInteger(
      readValue(data, 'tokens_prompt'),
    ),
    tokens_completion: readNullableNonnegativeSafeInteger(
      readValue(data, 'tokens_completion'),
    ),
    streamed: readNullableBoolean(readValue(data, 'streamed')),
    cancelled: readNullableBoolean(readValue(data, 'cancelled')),
    is_byok: readNullableBoolean(readValue(data, 'is_byok')),
    finish_reason: readNullableBoundedString(
      readValue(data, 'finish_reason'),
    ),
  })

  return Object.freeze({ data: generation })
}
