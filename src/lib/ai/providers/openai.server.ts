import { requestSub2ApiProvider } from '#/lib/sub2api.server'
import {
  createOpenAIErrorBody,
  openAIError,
  type OpenAIErrorType,
} from '#/lib/gateway-core/openai-compatible'

export async function createOpenAIChatCompletion(
  body: Record<string, unknown>,
  options: { apiKeyOverride?: string; signal?: AbortSignal } = {},
) {
  const bridged = await requestSub2ApiProvider({ provider: 'openai', endpointPath: 'chat/completions', body, ...options })
  if (bridged) return bridged
  return createOpenAICompatibleChatCompletion({
    apiKeyEnv: 'OPENAI_API_KEY',
    apiKeyOverride: options.apiKeyOverride,
    baseUrl: process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
    body,
    providerName: 'OpenAI',
    signal: options.signal,
  })
}

export async function createOpenAIEmbedding(
  body: Record<string, unknown>,
  options: { apiKeyOverride?: string; signal?: AbortSignal } = {},
) {
  const bridged = await requestSub2ApiProvider({ provider: 'openai', endpointPath: 'embeddings', body, ...options })
  if (bridged) return bridged
  return createOpenAICompatibleJsonPost({
    apiKeyEnv: 'OPENAI_API_KEY',
    apiKeyOverride: options.apiKeyOverride,
    baseUrl: process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
    body,
    endpointPath: 'embeddings',
    providerName: 'OpenAI',
    signal: options.signal,
  })
}

export async function createOpenAIResponse(
  body: Record<string, unknown>,
  options: { apiKeyOverride?: string; signal?: AbortSignal } = {},
) {
  const bridged = await requestSub2ApiProvider({ provider: 'openai', endpointPath: 'responses', body, ...options })
  if (bridged) return bridged
  return createOpenAICompatibleJsonPost({
    apiKeyEnv: 'OPENAI_API_KEY',
    apiKeyOverride: options.apiKeyOverride,
    baseUrl: process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
    body,
    endpointPath: 'responses',
    providerName: 'OpenAI',
    signal: options.signal,
  })
}

export async function createOpenAICompatibleChatCompletion(input: {
  apiKeyEnv: string
  apiKeyOverride?: string
  baseUrl: string
  body: Record<string, unknown>
  providerName: string
  signal?: AbortSignal
}) {
  return createOpenAICompatibleJsonPost({
    ...input,
    endpointPath: 'chat/completions',
  })
}

export async function createOpenAICompatibleJsonPost(input: {
  apiKeyEnv: string
  apiKeyOverride?: string
  baseUrl: string
  body: Record<string, unknown>
  endpointPath: string
  providerName: string
  signal?: AbortSignal
}) {
  const apiKey = input.apiKeyOverride ?? process.env[input.apiKeyEnv]

  if (!apiKey || apiKey === 'xxx') {
    return openAIError(
      `${input.apiKeyEnv} is not configured on this gateway.`,
      501,
      'provider_not_configured',
    )
  }

  const baseUrl = input.baseUrl.replace(/\/$/, '')
  const proxy = process.env.HTTPS_PROXY ?? process.env.HTTP_PROXY
  // One adapter invocation is one Provider Attempt. Only the gateway may
  // dispatch again, after recording this outcome and checking authorization,
  // credits and TPM for the next attempt (including after network failures).
  if (input.signal?.aborted) return requestCancelledResponse()
  let upstream: Response
  try {
    const { fetch: undiciFetch, ProxyAgent } = await import('undici')
    const dispatcher = proxy ? new ProxyAgent(proxy) : undefined
    upstream = (await undiciFetch(`${baseUrl}/${input.endpointPath}`, {
      body: JSON.stringify(input.body),
      dispatcher,
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
      },
      method: 'POST',
      signal: input.signal,
    })) as unknown as Response
  } catch (error) {
    if (input.signal?.aborted) return requestCancelledResponse()
    console.error(`${input.providerName} upstream request failed`, error)
    const response = openAIError(
      `${input.providerName} upstream request failed.`,
      502,
      'upstream_error',
    )
    response.headers.set('x-provider-attempts', '1')
    response.headers.set('x-provider-error-type', 'provider_unavailable')
    return response
  }
  return normalizeOpenAICompatibleUpstreamResponse({
    attempts: 1,
    providerName: input.providerName,
    upstream,
  })
}

function requestCancelledResponse() {
  return openAIError(
    'Request cancelled.',
    499,
    'request_cancelled',
    'api_error',
  )
}

export async function normalizeOpenAICompatibleUpstreamResponse(input: {
  attempts: number
  providerName: string
  upstream: Response
}) {
  if (input.upstream.ok) {
    return withOpenAIHeaders(input.upstream, input.attempts)
  }

  const error = await readOpenAICompatibleError(input.upstream)
  const errorBody = createOpenAIErrorBody({
    code: error.code,
    message: error.message,
    param: error.param,
    type: error.type,
  })
  const response = Response.json(
    {
      ...errorBody,
      error: {
        ...errorBody.error,
        metadata: {
          error_type: error.errorType,
          ...(error.providerCode && input.upstream.status !== 500
            ? { provider_code: error.providerCode }
            : {}),
          retryable: shouldRetry(input.upstream.status),
        },
      },
    },
    {
      headers: createGatewayProviderHeaders(input.upstream, input.attempts),
      status: input.upstream.status,
      statusText: input.upstream.statusText,
    },
  )
  response.headers.set('x-upstream-provider', input.providerName)
  response.headers.set('x-upstream-status', String(input.upstream.status))
  response.headers.set('x-provider-error-type', error.errorType)
  if (input.upstream.status !== 500) {
    setSafeProviderFactHeader(
      response.headers,
      'x-provider-code',
      error.providerCode,
    )
  }

  return response
}

function withOpenAIHeaders(upstream: Response, attempts: number) {
  const headers = createGatewayProviderHeaders(upstream, attempts)

  // Undici may collect the fetch Response while accounting awaits. Transfer
  // ownership now so its finalizer cannot cancel a still-unread upstream body.
  // pipeThrough preserves backpressure, errors, and downstream cancellation.
  const body = upstream.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>()) ?? null
  return new Response(body, {
    headers,
    status: upstream.status,
    statusText: upstream.statusText,
  })
}

function createGatewayProviderHeaders(upstream: Response, attempts: number) {
  const headers = new Headers()
  const contentType = upstream.headers.get('content-type') ?? 'application/json'
  headers.set('content-type', contentType)
  headers.set('x-provider-attempts', String(attempts))

  if (isEventStreamContentType(contentType)) {
    // Streaming responses must stay unbuffered end-to-end so SDK clients receive
    // token deltas as soon as the upstream provider emits each SSE frame.
    headers.set('cache-control', 'no-cache, no-transform')
    headers.set('connection', 'keep-alive')
    headers.set('x-accel-buffering', 'no')
    headers.set('x-gateway-streaming', 'true')
  }

  const requestId = upstream.headers.get('x-request-id')
  if (requestId) {
    headers.set('x-request-id', requestId)
  }

  const retryAfter = upstream.headers.get('retry-after')
  if (retryAfter) {
    headers.set('retry-after', retryAfter)
  }

  return headers
}

function isEventStreamContentType(contentType: string) {
  return contentType.toLowerCase().includes('text/event-stream')
}

function setSafeProviderFactHeader(
  headers: Headers,
  name: string,
  input: string | null,
) {
  if (input && /^[A-Za-z0-9_.:-]{1,100}$/.test(input)) {
    headers.set(name, input)
  }
}

async function readOpenAICompatibleError(upstream: Response) {
  const fallback = {
    code: 'upstream_error',
    errorType: canonicalErrorType(upstream.status),
    message: 'Upstream provider request failed.',
    param: null,
    providerCode: null,
    type: upstream.status >= 500 ? 'api_error' : 'invalid_request_error',
  } satisfies {
    code: string
    errorType: string
    message: string
    param: string | null
    providerCode: string | null
    type: OpenAIErrorType
  }

  const text = await upstream.text()

  if (!text) {
    return fallback
  }

  try {
    const parsed = JSON.parse(text) as unknown
    const parsedRecord = isRecord(parsed) ? parsed : {}
    const upstreamError = isRecord(parsedRecord.error) ? parsedRecord.error : {}
    const metadata = isRecord(upstreamError.metadata)
      ? upstreamError.metadata
      : {}
    const providerCode = readProviderCode(upstreamError, metadata)
    const errorType =
      readCanonicalErrorType(metadata.error_type) ??
      canonicalErrorType(upstream.status, providerCode)
    const message =
      typeof upstreamError?.message === 'string'
        ? sanitizeProviderMessage(upstreamError.message)
        : typeof parsedRecord.message === 'string'
          ? sanitizeProviderMessage(parsedRecord.message)
          : fallback.message

    return {
      code:
        readNonEmptyString(upstreamError.code) ??
        readNonEmptyString(metadata.provider_code) ??
        fallback.code,
      errorType,
      message: upstream.status === 500 ? fallback.message : message,
      param:
        typeof upstreamError?.param === 'string' ? upstreamError.param : null,
      providerCode,
      type: normalizeOpenAIErrorType(
        upstreamError?.type,
        openAIErrorType(upstream.status, errorType),
      ),
    }
  } catch {
    return {
      ...fallback,
      message:
        upstream.status === 500
          ? fallback.message
          : sanitizeProviderMessage(text),
    }
  }
}

function readProviderCode(
  upstreamError: Record<string, unknown>,
  metadata: Record<string, unknown>,
) {
  return (
    readNonEmptyString(metadata.provider_code) ??
    readNonEmptyString(upstreamError.status) ??
    readNonEmptyString(upstreamError.code)
  )
}

function canonicalErrorType(status: number, providerCode?: string | null) {
  const normalizedProviderCode = providerCode?.trim()
  const upstreamCanonicalType = readCanonicalErrorType(normalizedProviderCode)
  if (upstreamCanonicalType) {
    return upstreamCanonicalType
  }

  switch (normalizedProviderCode?.toUpperCase()) {
    case 'DEADLINE_EXCEEDED':
      return 'timeout'
    case 'FAILED_PRECONDITION':
    case 'INVALID_ARGUMENT':
      return 'invalid_request'
    case 'NOT_FOUND':
      return 'not_found'
    case 'PERMISSION_DENIED':
      return 'permission_denied'
    case 'RESOURCE_EXHAUSTED':
      return 'rate_limit_exceeded'
    case 'UNAUTHENTICATED':
      return 'authentication'
    case 'UNAVAILABLE':
      return 'provider_overloaded'
  }

  switch (status) {
    case 400:
      return 'invalid_request'
    case 401:
      return 'authentication'
    case 402:
      return 'payment_required'
    case 403:
      return 'permission_denied'
    case 404:
      return 'not_found'
    case 408:
      return 'timeout'
    case 429:
      return 'rate_limit_exceeded'
    case 502:
      return 'provider_unavailable'
    case 503:
      return 'provider_overloaded'
    case 504:
      return 'timeout'
    default:
      return status >= 500 ? 'server' : 'unmapped'
  }
}

const canonicalErrorTypes = new Set([
  'authentication',
  'content_policy_violation',
  'context_length_exceeded',
  'image_download_failed',
  'image_not_found',
  'image_too_large',
  'image_too_small',
  'invalid_image',
  'invalid_prompt',
  'invalid_request',
  'max_tokens_exceeded',
  'not_found',
  'payload_too_large',
  'payment_required',
  'permission_denied',
  'precondition_failed',
  'provider_overloaded',
  'provider_unavailable',
  'rate_limit_exceeded',
  'refusal',
  'server',
  'string_too_long',
  'timeout',
  'token_limit_exceeded',
  'unmapped',
  'unprocessable',
  'unsupported_image_format',
])

function readCanonicalErrorType(value: unknown) {
  const normalized = readNonEmptyString(value)?.toLowerCase()
  return normalized && canonicalErrorTypes.has(normalized) ? normalized : null
}

function openAIErrorType(status: number, errorType: string): OpenAIErrorType {
  if (errorType === 'authentication') {
    return 'authentication_error'
  }
  if (errorType === 'payment_required') {
    return 'billing_error'
  }
  if (errorType === 'permission_denied') {
    return 'permission_error'
  }
  if (errorType === 'rate_limit_exceeded') {
    return 'rate_limit_error'
  }
  return status >= 500 ? 'api_error' : 'invalid_request_error'
}

function readNonEmptyString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function sanitizeProviderMessage(value: string) {
  return value
    .replace(/(authorization:\s*bearer\s+)[^\s,;]+/gi, '$1[redacted]')
    .replace(
      /\b(?:AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{16,})\b/g,
      '[redacted]',
    )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1_000)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function normalizeOpenAIErrorType(
  input: unknown,
  fallback: OpenAIErrorType,
): OpenAIErrorType {
  return input === 'api_error' ||
    input === 'authentication_error' ||
    input === 'invalid_request_error' ||
    input === 'rate_limit_error'
    ? input
    : fallback
}

function shouldRetry(status: number) {
  return status === 408 || status === 429 || status >= 500
}
