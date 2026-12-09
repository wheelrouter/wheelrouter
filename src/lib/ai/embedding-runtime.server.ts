import { estimateModelCostMicroUsd, type GatewayModel } from './models'
import { listCallableGatewayModels } from './runtime-model-catalog.server'
import type { RuntimeModelCatalogContext } from './runtime-model-catalog'
import { executeProviderByokAttempts } from './provider-byok-attempts.server'
import {
  createOpenAIEmbedding,
  createOpenAICompatibleJsonPost,
} from './providers/openai.server'
import { openAIError } from '#/lib/gateway-core/openai-compatible'

export async function findCallableEmbeddingModel(
  id: string,
  context: RuntimeModelCatalogContext,
) {
  const models = await listCallableGatewayModels(context)
  // Embeddings do not support Chat routing suffixes, aliases, or a static fallback.
  return (
    models.find((model) => model.id === id && supportsEmbeddingModel(model)) ??
    null
  )
}

export function supportsEmbeddingModel(
  model: GatewayModel | null | undefined,
): model is GatewayModel {
  return Boolean(
    model &&
    (model.provider === 'openai' ||
      (model.provider === 'openrouter' &&
        model.billingMode === 'external_byok')) &&
    model.capabilities.output.includes('embeddings'),
  )
}

export function validateEmbeddingRequest(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return openAIError(
      'Request body must be a JSON object.',
      400,
      'invalid_body',
    )
  const body = value as Record<string, unknown>
  const { model, input, dimensions, encoding_format: encoding } = body
  if (typeof model !== 'string' || !model.trim())
    return openAIError(
      'model must be a non-empty string.',
      400,
      'invalid_model',
      'invalid_request_error',
      'model',
    )
  if (
    !(typeof input === 'string' && input.length > 0) &&
    !(
      Array.isArray(input) &&
      input.length > 0 &&
      input.every(
        (item): item is string => typeof item === 'string' && item.length > 0,
      )
    )
  )
    return openAIError(
      'input must be a non-empty string or a non-empty array of non-empty strings.',
      400,
      'invalid_input',
      'invalid_request_error',
      'input',
    )
  if (
    dimensions !== undefined &&
    (typeof dimensions !== 'number' ||
      !Number.isSafeInteger(dimensions) ||
      dimensions <= 0)
  )
    return openAIError(
      'dimensions must be a positive integer.',
      400,
      'invalid_dimensions',
      'invalid_request_error',
      'dimensions',
    )
  if (encoding !== undefined && encoding !== 'float' && encoding !== 'base64')
    return openAIError(
      'encoding_format must be "float" or "base64".',
      400,
      'invalid_encoding_format',
      'invalid_request_error',
      'encoding_format',
    )
  if (body.stream !== undefined)
    return openAIError(
      'Embeddings do not support streaming.',
      400,
      'unsupported_parameter',
      'invalid_request_error',
      'stream',
    )
  return { body, model, input }
}

export function validateEmbeddingParameters(
  body: Record<string, unknown>,
  model: GatewayModel,
) {
  for (const parameter of ['dimensions', 'encoding_format'] as const) {
    if (
      body[parameter] !== undefined &&
      !model.supportedParameters.includes(parameter)
    )
      return openAIError(
        `The selected model does not advertise ${parameter} support.`,
        400,
        'unsupported_parameter',
        'invalid_request_error',
        parameter,
      )
  }
  return null
}

export function calculateEmbeddingCosts(input: {
  model: GatewayModel
  promptTokens: number
  isByok: boolean
}) {
  if (!Number.isSafeInteger(input.promptTokens) || input.promptTokens < 0)
    throw new Error('Embedding token usage is invalid.')
  const upstreamCostMicroUsd = estimateModelCostMicroUsd({
    model: input.model,
    promptTokens: input.promptTokens,
  })
  return {
    upstreamCostMicroUsd,
    platformChargeMicroUsd: input.isByok ? 0 : upstreamCostMicroUsd,
  }
}

export async function executeEmbeddingForModel(input: {
  beforeAttempt?: (input: {
    attemptIndex: number
    credential: { id: string } | null
  }) => Promise<void>
  body: Record<string, unknown>
  model: GatewayModel
  context: RuntimeModelCatalogContext
  signal?: AbortSignal
}) {
  const { findByokCredentialsForRoute } = await import('#/lib/byok.server')
  // Re-read current authorization at dispatch: catalog cache is never credential authority.
  const credentials = await findByokCredentialsForRoute({
    ...input.context,
    modelId: input.model.id,
    provider: input.model.provider,
  })
  const { provider: _provider, input_type: _inputType, ...body } = input.body
  const upstreamBody = { ...body, model: input.model.upstreamModel }
  if (input.model.provider === 'openai') {
    return executeProviderByokAttempts({
      beforeAttempt: input.beforeAttempt,
      credentials,
      signal: input.signal,
      execute: (credential) =>
        createOpenAIEmbedding(upstreamBody, {
          apiKeyOverride: credential?.apiKey,
          signal: input.signal,
        }),
    })
  }
  const attempts: Array<{
    byok: boolean
    latencyMs: number
    status: number
    upstreamId?: string
    errorType?: string
  }> = []
  let result: {
    attempts: typeof attempts
    credential: (typeof credentials)[number] | null
    response: Response
  } = {
    attempts,
    credential: null,
    response: openAIError(
      'A current scoped OpenRouter BYOK credential is required.',
      403,
      'openrouter_byok_required',
      'permission_error',
      'model',
    ),
  }
  if (
    input.model.provider !== 'openrouter' ||
    input.model.billingMode !== 'external_byok'
  )
    return result
  const baseUrl = new URL(
    process.env.OPENROUTER_BASE_URL?.trim() || 'https://openrouter.ai/api/v1',
  )
  if (
    baseUrl.protocol !== 'https:' &&
    !['localhost', '127.0.0.1', '[::1]'].includes(baseUrl.hostname)
  )
    throw new Error('OpenRouter base URL must use HTTPS or loopback.')
  // No null/shared slot: revoked or exhausted BYOK credentials never select platform funding.
  for (const [attemptIndex, credential] of [...credentials]
    .sort(
      (a, b) =>
        Number(a.isFallback) - Number(b.isFallback) ||
        a.sortOrder - b.sortOrder,
    )
    .entries()) {
    await input.beforeAttempt?.({ attemptIndex, credential })
    const startedAt = Date.now()
    const response = await createOpenAICompatibleJsonPost({
      apiKeyEnv: 'OPENROUTER_API_KEY',
      apiKeyOverride: credential.apiKey,
      baseUrl: baseUrl.toString(),
      body: upstreamBody,
      endpointPath: 'embeddings',
      providerName: 'OpenRouter',
      signal: input.signal,
    })
    attempts.push({
      byok: true,
      latencyMs: Date.now() - startedAt,
      status: response.status,
      upstreamId: response.headers.get('x-request-id') ?? undefined,
      errorType: response.headers.get('x-provider-error-type') ?? undefined,
    })
    result = { attempts, credential, response }
    if (response.ok || response.status === 499 || input.signal?.aborted) break
  }
  return result
}
