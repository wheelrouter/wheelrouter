import { readJsonObjectBody } from '#/lib/http-json'
import { authenticateApiRequest, openAIError } from '#/lib/openai-compatible'
import type {
  ProviderChannelMutationInput,
  ProviderChannelSafeRecord,
  ProviderChannelValidationError,
} from '#/lib/provider-channels.server'
import { isProviderChannelRecoveryProbeDue } from '#/lib/ai/provider-channel-recovery-policy'

export type PublicProviderChannelMutationInput = Record<string, unknown>

const publicMutationFields = new Set([
  'base_url',
  'data_policy',
  'key_reference',
  'name',
  'priority',
  'provider',
  'regions',
  'routing_group',
  'status',
  'supported_models',
  'supports_streaming',
  'supports_structured_outputs',
  'supports_tools',
  'weight',
])

const privateResponseHeaders = {
  'cache-control': 'private, no-store',
  vary: 'Authorization',
}

export async function handleProviderChannelListRequest(request: Request) {
  const authResult = await requireProviderChannelManagementKey(request)
  if (authResult instanceof Response) return authResult

  const { listProviderChannelsForOperator } = await import(
    '#/lib/provider-channels.server'
  )
  const channels = await listProviderChannelsForOperator()
  return Response.json({
    data: channels.map(toProviderChannelApiRecord),
    object: 'list',
  }, { headers: privateResponseHeaders })
}

export async function handleProviderChannelCreateRequest(request: Request) {
  const authResult = await requireProviderChannelManagementKey(request)
  if (authResult instanceof Response) return authResult

  const parsed = await readJsonObjectBody<PublicProviderChannelMutationInput>(request)
  if (!parsed.ok) return parsed.response
  const input = normalizeProviderChannelMutationInput(parsed.body)
  if (!input) return unknownProviderChannelFieldError()

  const { createProviderChannelForOperator } = await import(
    '#/lib/provider-channels.server'
  )
  const result = await createProviderChannelForOperator(input)
  if (!result) return providerChannelStorageError()
  if ('error' in result) return providerChannelValidationError(result.error)
  return Response.json(toProviderChannelApiRecord(result), {
    headers: privateResponseHeaders,
    status: 201,
  })
}

export async function handleProviderChannelUpdateRequest(
  request: Request,
  id: string,
) {
  const authResult = await requireProviderChannelManagementKey(request)
  if (authResult instanceof Response) return authResult

  const parsed = await readJsonObjectBody<PublicProviderChannelMutationInput>(request)
  if (!parsed.ok) return parsed.response
  const input = normalizeProviderChannelMutationInput(parsed.body)
  if (!input) return unknownProviderChannelFieldError()

  const { updateProviderChannelForOperator } = await import(
    '#/lib/provider-channels.server'
  )
  const result = await updateProviderChannelForOperator(id, input)
  if (!result) return providerChannelNotFound()
  if ('error' in result) return providerChannelValidationError(result.error)
  return Response.json(toProviderChannelApiRecord(result), {
    headers: privateResponseHeaders,
  })
}

async function requireProviderChannelManagementKey(request: Request) {
  const authResult = await authenticateApiRequest(request)
  if (authResult instanceof Response) return authResult
  if (!authResult.canManageKeys) {
    return openAIError(
      'Only management keys can manage provider channels.',
      403,
      'management_permission_required',
      'permission_error',
    )
  }
  return authResult
}

function providerChannelValidationError(error: ProviderChannelValidationError) {
  return openAIError(
    `Provider channel is invalid: ${error}.`,
    400,
    error,
    'invalid_request_error',
  )
}

function providerChannelNotFound() {
  return openAIError(
    'Provider channel not found.',
    404,
    'provider_channel_not_found',
    'invalid_request_error',
  )
}

function providerChannelStorageError() {
  return openAIError(
    'Provider channel could not be created.',
    500,
    'provider_channel_store_failed',
    'api_error',
  )
}

function unknownProviderChannelFieldError() {
  return openAIError(
    'Provider channel request contains an unsupported field.',
    400,
    'unknown_provider_channel_field',
    'invalid_request_error',
  )
}

export function normalizeProviderChannelMutationInput(
  body: PublicProviderChannelMutationInput,
): ProviderChannelMutationInput | null {
  if (Object.keys(body).some((key) => !publicMutationFields.has(key))) return null
  const input: ProviderChannelMutationInput = {}
  copy(body, input, 'name', 'name')
  copy(body, input, 'provider', 'provider')
  copy(body, input, 'status', 'status')
  copy(body, input, 'priority', 'priority')
  copy(body, input, 'weight', 'weight')
  copy(body, input, 'regions', 'regions')
  copy(body, input, 'base_url', 'baseUrl')
  copy(body, input, 'data_policy', 'dataPolicy')
  copy(body, input, 'key_reference', 'keyReference')
  copy(body, input, 'routing_group', 'routingGroup')
  copy(body, input, 'supported_models', 'supportedModels')
  copy(body, input, 'supports_streaming', 'supportsStreaming')
  copy(body, input, 'supports_structured_outputs', 'supportsStructuredOutputs')
  copy(body, input, 'supports_tools', 'supportsTools')
  return input
}

function copy(
  source: PublicProviderChannelMutationInput,
  target: ProviderChannelMutationInput,
  publicKey: string,
  internalKey: keyof ProviderChannelMutationInput,
) {
  if (Object.prototype.hasOwnProperty.call(source, publicKey)) {
    target[internalKey] = source[publicKey]
  }
}

// Enumerate the public shape at the API boundary. Even if a future store row
// accidentally carries credential material, it cannot cross this response.
export function toProviderChannelApiRecord(channel: ProviderChannelSafeRecord) {
  return {
    base_url: channel.baseUrl,
    created_at: channel.createdAt.toISOString(),
    data_policy: channel.dataPolicy,
    failure_count: channel.failureCount,
    features: {
      streaming: channel.features.streaming,
      structured_outputs: channel.features.structuredOutputs,
      tools: channel.features.tools,
    },
    id: channel.id,
    key_configured: channel.keyConfigured,
    last_error_code: channel.lastErrorCode,
    last_healthy_at: channel.lastHealthyAt?.toISOString() ?? null,
    name: channel.name,
    next_recovery_probe_at: channel.nextRecoveryProbeAt?.toISOString() ?? null,
    priority: channel.priority,
    provider: channel.provider,
    recovery_probe_due: isProviderChannelRecoveryProbeDue({
      failureCount: channel.failureCount,
      lastFailureAt: channel.updatedAt,
      status: channel.status,
    }, new Date()),
    regions: channel.regions,
    routing_group: channel.routingGroup,
    status: channel.status,
    supported_models: channel.supportedModels,
    updated_at: channel.updatedAt.toISOString(),
    weight: channel.weight,
  }
}
