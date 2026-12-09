import { checkManagedTextRequest } from '#/lib/sub2api-managed-text-policy.server'
export {
  createOpenAIErrorBody,
  openAIError,
  readBearerToken,
  type OpenAIErrorBody,
  type OpenAIErrorType,
} from '#/lib/gateway-core/openai-compatible'

import { openAIError, readBearerToken } from '#/lib/gateway-core/openai-compatible'
import { readJsonBody, type JsonBodyResult } from '#/lib/http-json'

// These exact routes reach managed inference. Legacy /completions still uses
// the direct/BYOK adapter, so matching only the final URL segment is unsafe.
const managedInferencePaths = new Set([
  '/chat/completions',
  '/v1/chat/completions',
  '/api/v1/chat/completions',
  '/api/chat/completions',
  '/responses',
  '/v1/responses',
  '/api/v1/responses',
  '/images',
])

export async function readOpenAIJsonObjectBody<T extends Record<string, unknown>>(
  request: Request,
): Promise<JsonBodyResult<T>> {
  const parsed = await readJsonBody<unknown>(request)

  if (!parsed.ok) {
    return {
      ok: false,
      response: openAIError('Request body must be valid JSON.', 400, 'invalid_json'),
    }
  }

  if (
    parsed.body === null ||
    typeof parsed.body !== 'object' ||
    Array.isArray(parsed.body)
  ) {
    return {
      ok: false,
      response: openAIError(
        'Request body must be a JSON object.',
        400,
        'invalid_request',
      ),
    }
  }

  // OpenAI-compatible endpoints still require object-shaped request payloads,
  // but they must keep the OpenAI error envelope instead of the dashboard
  // control-plane `{ code, error }` response shape.
  return { body: parsed.body as T, ok: true }
}

export async function authenticateApiRequest(request: Request) {
  const apiKey = readBearerToken(request)

  if (!apiKey) {
    return openAIError(
      'Missing bearer API key.',
      401,
      'missing_api_key',
      'authentication_error',
    )
  }

  const { findUserIdByApiKey } = await import('#/lib/api-keys.server')
  const result = await findUserIdByApiKey(apiKey)

  if (!result) {
    return openAIError(
      'Invalid API key.',
      401,
      'invalid_api_key',
      'authentication_error',
    )
  }

  if ('disabled' in result) {
    return openAIError(
      'API key is disabled.',
      403,
      'disabled_api_key',
      'authentication_error',
    )
  }

  if ('expired' in result) {
    return openAIError(
      'API key is expired.',
      401,
      'expired_api_key',
      'authentication_error',
    )
  }

  const { isRuntimeInvitationUserAllowed } = await import('#/lib/invitation-runtime-policy.server')
  const identities = new Set([result.userId, result.creatorUserId].filter((id): id is string => typeof id === 'string'))
  for (const userId of identities) {
    if (!await isRuntimeInvitationUserAllowed(userId)) return openAIError(
      'An active invitation is required to use this gateway.', 403,
      'invitation_required', 'permission_error',
    )
  }

  return result
}

export async function authenticateInferenceApiRequest(request: Request) {
  const result = await authenticateApiRequest(request)

  if (result instanceof Response) {
    return result
  }

  if (result.canManageKeys) {
    return openAIError(
      'Management API keys cannot be used for inference.',
      403,
      'permission_denied',
      'permission_error',
    )
  }

  const textPolicyError = await checkManagedTextRequest(request)
  if (textPolicyError) return textPolicyError

  const { checkPlatformInferenceRequest } = await import('#/lib/platform-model-policy.server')
  const modelPolicyError = await checkPlatformInferenceRequest(request)
  if (modelPolicyError) return modelPolicyError

  if (process.env.SUB2API_MANAGED_ENABLED === 'true' &&
      !managedInferencePaths.has(new URL(request.url).pathname)) {
    return openAIError('This native account currently supports Chat Completions, Responses, and explicitly configured image generation only.',
      400, 'managed_core_unsupported_endpoint', 'invalid_request_error')
  }

  return result
}

export async function authenticateOptionalApiRequest(request: Request) {
  const apiKey = readBearerToken(request)

  if (!apiKey) {
    return null
  }

  const { findUserIdByApiKey } = await import('#/lib/api-keys.server')
  const result = await findUserIdByApiKey(apiKey)

  if (!result) {
    return openAIError(
      'Invalid API key.',
      401,
      'invalid_api_key',
      'authentication_error',
    )
  }

  if ('disabled' in result) {
    return openAIError(
      'API key is disabled.',
      403,
      'disabled_api_key',
      'authentication_error',
    )
  }

  if ('expired' in result) {
    return openAIError(
      'API key is expired.',
      401,
      'expired_api_key',
      'authentication_error',
    )
  }

  const { isRuntimeInvitationUserAllowed } = await import('#/lib/invitation-runtime-policy.server')
  const identities = new Set([result.userId, result.creatorUserId].filter((id): id is string => typeof id === 'string'))
  for (const userId of identities) {
    if (!await isRuntimeInvitationUserAllowed(userId)) return openAIError(
      'An active invitation is required to use this gateway.', 403,
      'invitation_required', 'permission_error',
    )
  }

  return result
}
