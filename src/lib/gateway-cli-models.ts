import { types as nodeUtilTypes } from 'node:util'

const MAX_MODELS_RESPONSE_ENTRIES = 10_000
const MAX_MODEL_TEXT_LENGTH = 512

export type GatewayCliModel = Readonly<{
  id: string
  object: 'model'
  name?: string
  context_length?: number
}>

export type GatewayCliModelsResponse = Readonly<{
  object: 'list'
  data: ReadonlyArray<GatewayCliModel>
}>

function invalidResponse(): never {
  throw new TypeError('Invalid models response')
}

function isPlainRecord(value: unknown): value is Record<PropertyKey, unknown> {
  if (typeof value !== 'object' || value === null || nodeUtilTypes.isProxy(value)) {
    return false
  }

  try {
    const prototype = Object.getPrototypeOf(value)
    return prototype === Object.prototype || prototype === null
  } catch {
    return false
  }
}

function ownDataDescriptors(value: object): PropertyDescriptorMap {
  if (nodeUtilTypes.isProxy(value)) invalidResponse()

  try {
    const descriptors = Object.getOwnPropertyDescriptors(value)
    for (const descriptor of Object.values(descriptors)) {
      if ('get' in descriptor || 'set' in descriptor) invalidResponse()
    }
    return descriptors
  } catch {
    return invalidResponse()
  }
}

function boundedString(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_MODEL_TEXT_LENGTH
  )
}

function parseModel(value: unknown): GatewayCliModel {
  if (!isPlainRecord(value)) invalidResponse()
  const descriptors = ownDataDescriptors(value)

  const id = descriptors.id?.value
  if (!boundedString(id)) invalidResponse()

  const model: {
    id: string
    object: 'model'
    name?: string
    context_length?: number
  } = { id, object: 'model' }

  const name = descriptors.name?.value
  if (boundedString(name)) model.name = name

  const contextLength = descriptors.context_length?.value
  if (
    Number.isSafeInteger(contextLength) &&
    typeof contextLength === 'number'
  ) {
    model.context_length = contextLength
  }

  return Object.freeze(model)
}

export function parseGatewayCliModelsResponse(
  input: unknown,
  limit: number,
): GatewayCliModelsResponse {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError('Model limit must be an integer from 1 to 100')
  }
  if (!isPlainRecord(input)) invalidResponse()

  const topLevelDescriptors = ownDataDescriptors(input)
  if (
    Reflect.ownKeys(topLevelDescriptors).length !== 1 ||
    !Object.prototype.hasOwnProperty.call(topLevelDescriptors, 'data')
  ) {
    invalidResponse()
  }

  const data = topLevelDescriptors.data?.value
  if (!Array.isArray(data) || nodeUtilTypes.isProxy(data)) invalidResponse()

  const arrayDescriptors = ownDataDescriptors(data)
  const length = arrayDescriptors.length?.value
  if (
    !Number.isSafeInteger(length) ||
    typeof length !== 'number' ||
    length < 0 ||
    length > MAX_MODELS_RESPONSE_ENTRIES
  ) {
    invalidResponse()
  }

  const models: GatewayCliModel[] = []
  for (let index = 0; index < length; index += 1) {
    const descriptor = arrayDescriptors[index]
    if (!descriptor || !('value' in descriptor)) invalidResponse()
    const model = parseModel(descriptor.value)
    if (models.length < limit) models.push(model)
  }

  return Object.freeze({
    object: 'list' as const,
    data: Object.freeze(models),
  })
}
