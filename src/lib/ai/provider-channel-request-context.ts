import type { ProviderId } from '#/lib/ai/models'
import type { RequiredProviderCapabilities } from '#/lib/ai/provider-capability-policy'

const PROVIDER_IDS = [
  'anthropic',
  'baidu',
  'bytedance-seed',
  'deepseek',
  'gateway',
  'gemini',
  'groq',
  'mistral',
  'moonshotai',
  'openai',
  'openrouter',
  'qwen',
  'tencent',
  'together',
  'xai',
  'z-ai',
] as const satisfies readonly ProviderId[]

const providerIds = new Set<string>(PROVIDER_IDS)
const MAX_REQUEST_SEED_LENGTH = 256

export type ProviderChannelRequestSelectionContext = Readonly<{
  providerOrder?: readonly ProviderId[]
  requestSeed?: string
  required: Readonly<RequiredProviderCapabilities>
}>

export type ProviderChannelRequestContextOptions = Readonly<{
  providerOrder?: unknown
  requestSeed?: unknown
}>

/**
 * Extracts the credential-free inputs needed by provider-channel selection.
 * The chat body is expected to have passed request validation, but this seam
 * still fails closed when called independently with malformed routing input.
 */
export function extractProviderChannelRequestContext(
  body: Readonly<Record<string, unknown>>,
  options: ProviderChannelRequestContextOptions = {},
): ProviderChannelRequestSelectionContext {
  const required = Object.freeze({
    json: requiresJsonResponse(body.response_format),
    stream: body.stream === true,
    tools: Array.isArray(body.tools) && body.tools.length > 0,
  })
  const providerOrder = readProviderOrder(
    options.providerOrder === undefined
      ? readProviderOrderInput(body.provider)
      : options.providerOrder,
  )
  const requestSeed = readRequestSeed(options.requestSeed)

  return Object.freeze({
    ...(providerOrder ? { providerOrder } : {}),
    ...(requestSeed ? { requestSeed } : {}),
    required,
  })
}

function readProviderOrderInput(input: unknown) {
  return isRecord(input) ? input.order : undefined
}

function readProviderOrder(input: unknown): readonly ProviderId[] | undefined {
  if (!Array.isArray(input) || input.length === 0) return undefined

  const providers = new Set<ProviderId>()
  for (const value of input) {
    if (!isProviderId(value) || providers.has(value)) return undefined
    providers.add(value)
  }

  return Object.freeze([...providers])
}

function readRequestSeed(input: unknown) {
  if (
    typeof input !== 'string' ||
    input.length === 0 ||
    input.length > MAX_REQUEST_SEED_LENGTH ||
    input.trim() !== input
  ) {
    return undefined
  }

  return input
}

function requiresJsonResponse(input: unknown) {
  if (!isRecord(input)) return false
  return input.type === 'json_object' || input.type === 'json_schema'
}

function isProviderId(input: unknown): input is ProviderId {
  return typeof input === 'string' && providerIds.has(input)
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}
