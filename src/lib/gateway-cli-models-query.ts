const DEFAULT_MODELS_LIMIT = 20
const PROVIDER_SLUG_PATTERN = /^[a-z0-9._-]{1,100}$/
const INPUT_MODALITIES = new Set([
  'text',
  'image',
  'file',
  'audio',
  'video',
] as const)

export type GatewayCliModelsInputModality =
  | 'text'
  | 'image'
  | 'file'
  | 'audio'
  | 'video'

export type GatewayCliModelsQuery = Readonly<{
  limit: number
  provider?: string
  inputModality?: GatewayCliModelsInputModality
}>

export class GatewayCliModelsQueryError extends Error {
  override readonly name = 'GatewayCliModelsQueryError'
  readonly code = 'invalid_arguments' as const

  constructor() {
    super('Invalid models arguments.')
  }
}

export function parseGatewayCliModelsQuery(
  tokens: readonly string[],
): GatewayCliModelsQuery {
  let limit = DEFAULT_MODELS_LIMIT
  let provider: string | undefined
  let inputModality: GatewayCliModelsInputModality | undefined
  let sawLimit = false
  let sawProvider = false
  let sawInputModality = false

  for (let index = 0; index < tokens.length; index += 2) {
    const flag = tokens[index]
    const value = tokens[index + 1]
    if (value === undefined) invalidArguments()

    if (flag === '--limit') {
      if (sawLimit || !/^\d+$/.test(value)) invalidArguments()
      const parsedLimit = Number(value)
      if (
        !Number.isSafeInteger(parsedLimit)
        || parsedLimit < 1
        || parsedLimit > 100
      ) {
        invalidArguments()
      }
      limit = parsedLimit
      sawLimit = true
      continue
    }

    if (flag === '--provider') {
      if (sawProvider || !PROVIDER_SLUG_PATTERN.test(value)) invalidArguments()
      provider = value
      sawProvider = true
      continue
    }

    if (flag === '--input-modality') {
      if (sawInputModality || !isInputModality(value)) invalidArguments()
      inputModality = value
      sawInputModality = true
      continue
    }

    invalidArguments()
  }

  return Object.freeze({
    limit,
    ...(provider === undefined ? {} : { provider }),
    ...(inputModality === undefined ? {} : { inputModality }),
  })
}

export function buildGatewayCliModelsPath(query: GatewayCliModelsQuery): string {
  const searchParams = new URLSearchParams()
  if (query.provider !== undefined) {
    searchParams.set('provider', query.provider)
  }
  if (query.inputModality !== undefined) {
    searchParams.set('input_modalities', query.inputModality)
  }
  const serialized = searchParams.toString()
  return serialized === '' ? 'models' : `models?${serialized}`
}

function isInputModality(value: string): value is GatewayCliModelsInputModality {
  return INPUT_MODALITIES.has(value as GatewayCliModelsInputModality)
}

function invalidArguments(): never {
  throw new GatewayCliModelsQueryError()
}
