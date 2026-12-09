import { authenticateInferenceApiRequest, openAIError } from '#/lib/openai-compatible'
import { handleManagedCoreImageGeneration } from '#/lib/sub2api-managed-image.server'
import { readManagedCoreConfig } from '#/lib/sub2api-managed-client.server'
import { readManagedImageModels } from '#/lib/sub2api-managed-image-config'

type ImageGenerationRequestBody = {
  aspect_ratio?: unknown
  background?: unknown
  input_references?: unknown
  model?: unknown
  n?: unknown
  output_compression?: unknown
  output_format?: unknown
  prompt?: unknown
  provider?: unknown
  quality?: unknown
  resolution?: unknown
  seed?: unknown
  size?: unknown
  stream?: unknown
}

const IMAGE_FORMATS = new Set(['png', 'jpeg', 'webp'])
const IMAGE_QUALITIES = new Set(['auto', 'low', 'medium', 'high'])
const SIZE_PATTERN = /^\d{2,5}x\d{2,5}$/

export async function handleImageGenerationApiPost(request: Request) {
  const authResult = await authenticateInferenceApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const parsed = await readJsonObject(request)

  if (parsed instanceof Response) {
    return parsed
  }

  const validation = validateImageGenerationRequestBody(parsed)

  if (validation instanceof Response) {
    return validation
  }

  const managedResponse = await handleManagedCoreImageGeneration({
    actor: authResult,
    body: parsed,
    request,
  })
  if (managedResponse) return managedResponse

  return openAIError(
    'Image generation is part of the OpenRouter-compatible API surface, but this gateway has not certified a production image adapter, pricing, and usage ledger yet.',
    501,
    'unsupported_openrouter_endpoint',
    'invalid_request_error',
  )
}

export function handleImageModelsListRequest() {
  return Response.json({ data: listConfiguredImageModels() })
}

export async function handleImageModelEndpointsRequest(
  request: Request,
  author: string,
  slug: string,
) {
  const authResult = await authenticateInferenceApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  if (!isNonEmptyString(author) || !isNonEmptyString(slug)) {
    return openAIError(
      'Image model author and slug are required.',
      400,
      'invalid_image_model',
      'invalid_request_error',
      'model',
    )
  }

  const id = `${author}/${slug}`
  const model = listConfiguredImageModels().find(candidate => candidate.id === id)
  if (!model) return openAIError('Image model endpoints are not configured on this gateway.', 404,
    'image_model_not_found', 'invalid_request_error', 'model')
  return Response.json({ id: model.id, endpoints: model.endpoints })
}

function listConfiguredImageModels() {
  try {
    if (!readManagedCoreConfig()) return []
    return readManagedImageModels().map(model => ({
      id: model.id,
      name: model.name,
      created: 0,
      description: 'Account-scoped image generation through the configured Sub2API managed group.',
      architecture: { input_modalities: ['text', 'image'], output_modalities: ['image'] },
      supported_parameters: ['background', 'n', 'output_compression', 'output_format', 'prompt', 'quality', 'size', 'stream'],
      supports_streaming: true,
      endpoints: [{ name: 'Sub2API managed', model_name: model.upstreamModel,
        max_cost_micro_usd: model.maxCostMicroUsd, max_images: model.maxImages,
        allowed_sizes: model.allowedSizes, allowed_qualities: model.allowedQualities }],
    }))
  } catch {
    return []
  }
}

async function readJsonObject(request: Request) {
  let body: unknown

  try {
    body = await request.json()
  } catch {
    return openAIError('Request body must be valid JSON.', 400, 'invalid_json')
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return openAIError('Request body must be a JSON object.', 400, 'invalid_body')
  }

  return body as Record<string, unknown>
}

function validateImageGenerationRequestBody(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return openAIError('Request body must be a JSON object.', 400, 'invalid_body')
  }

  const input = body as ImageGenerationRequestBody

  if (!isNonEmptyString(input.prompt)) {
    return fieldError('prompt is required.', 'missing_prompt', 'prompt')
  }

  if (!isNonEmptyString(input.model)) {
    return fieldError('model is required.', 'missing_model', 'model')
  }

  if (input.n !== undefined && !isPositiveInteger(input.n)) {
    return fieldError('n must be a positive integer.', 'invalid_n', 'n')
  }

  if (input.seed !== undefined && !Number.isInteger(input.seed)) {
    return fieldError('seed must be an integer.', 'invalid_seed', 'seed')
  }

  if (
    input.output_compression !== undefined &&
    (typeof input.output_compression !== 'number' ||
      input.output_compression < 0 ||
      input.output_compression > 100)
  ) {
    return fieldError(
      'output_compression must be a number between 0 and 100.',
      'invalid_output_compression',
      'output_compression',
    )
  }

  if (
    input.output_format !== undefined &&
    !isKnownString(input.output_format, IMAGE_FORMATS)
  ) {
    return fieldError(
      'output_format is not supported.',
      'invalid_output_format',
      'output_format',
    )
  }

  if (input.quality !== undefined && !isKnownString(input.quality, IMAGE_QUALITIES)) {
    return fieldError('quality is not supported.', 'invalid_quality', 'quality')
  }

  if (
    input.size !== undefined &&
    (!isNonEmptyString(input.size) || !SIZE_PATTERN.test(input.size))
  ) {
    return fieldError('size must use WIDTHxHEIGHT format.', 'invalid_size', 'size')
  }

  if (input.input_references !== undefined && !Array.isArray(input.input_references)) {
    return fieldError(
      'input_references must be an array.',
      'invalid_input_references',
      'input_references',
    )
  }

  if (input.provider !== undefined && !isPlainObject(input.provider)) {
    return fieldError('provider must be an object.', 'invalid_provider', 'provider')
  }

  if (input.stream !== undefined && typeof input.stream !== 'boolean') {
    return fieldError('stream must be a boolean.', 'invalid_stream', 'stream')
  }

  return input
}

function fieldError(message: string, code: string, param: string) {
  return openAIError(message, 400, code, 'invalid_request_error', param)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isPositiveInteger(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

function isKnownString(value: unknown, allowed: Set<string>) {
  return typeof value === 'string' && allowed.has(value)
}

function isPlainObject(value: unknown) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}
