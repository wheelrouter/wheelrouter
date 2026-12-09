export type JsonBodyResult<T> =
  | { body: T; ok: true }
  | { ok: false; response: Response }

export const API_ERROR_CODES = {
  apiKeyNotFound: 'api_key_not_found',
  apiKeyOperationFailed: 'api_key_operation_failed',
  appNotFound: 'app_not_found',
  generationNotFound: 'generation_not_found',
  invalidJson: 'invalid_json',
  invalidOrigin: 'invalid_origin',
  invalidRequest: 'invalid_request',
  invalidQuery: 'invalid_query',
  invalidApp: 'invalid_app',
  invalidStripeSignature: 'invalid_stripe_signature',
  missingCredentialId: 'missing_credential_id',
  missingAppId: 'missing_app_id',
  missingKeyId: 'missing_key_id',
  missingPresetId: 'missing_preset_id',
  missingPresetVersionId: 'missing_preset_version_id',
  missingStripeSignature: 'missing_stripe_signature',
  modelNotFound: 'model_not_found',
  providerCredentialInvalid: 'provider_credential_invalid',
  providerKeyRequired: 'provider_key_required',
  presetInvalidPatch: 'preset_invalid_patch',
  presetInvalidStatus: 'preset_invalid_status',
  presetNotFound: 'preset_not_found',
  presetVersionNotFound: 'preset_version_not_found',
  stripeNotConfigured: 'stripe_not_configured',
  stripeWebhookNotConfigured: 'stripe_webhook_not_configured',
  stripeWebhookProcessingFailed: 'stripe_webhook_processing_failed',
  unauthorized: 'unauthorized',
  unsupportedProvider: 'unsupported_provider',
} as const

export type ApiErrorCode =
  (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES]

export function apiErrorResponse(
  code: ApiErrorCode,
  error: string,
  status: number,
) {
  // Control-plane APIs use a compact `{ code, error }` envelope. Public
  // OpenAI-compatible routes keep their own error shape in openai-compatible.ts.
  // Code strings are an external contract for UI, docs, and future SDK clients.
  return Response.json({ code, error }, { status })
}

export function unauthorizedResponse() {
  return apiErrorResponse(API_ERROR_CODES.unauthorized, 'Unauthorized', 401)
}

export function requireSameOriginMutation(request: Request) {
  const origin = request.headers.get('origin')
  let requestOrigin: string | null = null

  try {
    requestOrigin = new URL(request.url).origin
  } catch {
    // Invalid request URLs are never trusted mutation origins.
  }

  if (!origin || !requestOrigin || origin !== requestOrigin) {
    return apiErrorResponse(
      API_ERROR_CODES.invalidOrigin,
      'Mutation requests must come from the same origin.',
      403,
    )
  }

  return null
}

export function readRequiredString(
  value: unknown,
  error: { code: ApiErrorCode; message: string },
) {
  if (typeof value !== 'string') {
    return {
      ok: false as const,
      response: apiErrorResponse(error.code, error.message, 400),
    }
  }

  const trimmed = value.trim()

  if (!trimmed) {
    return {
      ok: false as const,
      response: apiErrorResponse(error.code, error.message, 400),
    }
  }

  // Route handlers should pass canonical ids into storage functions. Keeping
  // trimming here prevents each control-plane endpoint from inventing slightly
  // different blank-string semantics.
  return { ok: true as const, value: trimmed }
}

export function readOptionalQueryString(value: string | null, maxLength = 120) {
  if (value === null) {
    return undefined
  }

  const trimmed = value.trim()

  if (!trimmed) {
    return undefined
  }

  // Bound query/filter strings before they hit lower layers. This keeps UI
  // filters predictable and avoids letting accidental pasted blobs become SQL
  // pattern inputs.
  return trimmed.slice(0, maxLength)
}

export function readOptionalFiniteNumber(value: string | null) {
  if (value === null || !value.trim()) {
    return undefined
  }

  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

export async function readJsonBody<T>(request: Request): Promise<JsonBodyResult<T>> {
  try {
    return { body: (await request.json()) as T, ok: true }
  } catch {
    // API clients need a stable machine-readable code. The human message can be
    // localized by the caller later, but `invalid_json` should remain stable.
    return {
      ok: false,
      response: apiErrorResponse(
        API_ERROR_CODES.invalidJson,
        'Request body must be valid JSON.',
        400,
      ),
    }
  }
}

export async function readJsonObjectBody<T extends Record<string, unknown>>(
  request: Request,
  error: { code?: ApiErrorCode; message?: string } = {},
): Promise<JsonBodyResult<T>> {
  const parsed = await readJsonBody<unknown>(request)

  if (!parsed.ok) {
    return parsed
  }

  if (
    parsed.body === null ||
    typeof parsed.body !== 'object' ||
    Array.isArray(parsed.body)
  ) {
    return {
      ok: false,
      response: apiErrorResponse(
        error.code ?? API_ERROR_CODES.invalidRequest,
        error.message ?? 'Request body must be a JSON object.',
        400,
      ),
    }
  }

  // Most control-plane endpoints accept object-shaped JSON payloads. Centralizing
  // this guard prevents accidental 500s from `null` or array bodies before a
  // route-specific parser can apply stricter business validation.
  return { body: parsed.body as T, ok: true }
}
