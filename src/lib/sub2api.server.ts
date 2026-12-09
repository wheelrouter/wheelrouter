import { resolveSub2ApiProvider } from '#/lib/sub2api-config'
import { openAIError } from '#/lib/gateway-core/openai-compatible'

type Sub2ApiRequest = {
  provider: string
  endpointPath: 'chat/completions' | 'responses' | 'embeddings'
  body: Record<string, unknown>
  apiKeyOverride?: string
  signal?: AbortSignal
}

/** null means the original provider/BYOK path still owns this request. */
export async function requestSub2ApiProvider(input: Sub2ApiRequest): Promise<Response | null> {
  // Even an empty override is a user credential decision: it must never select
  // a shared sub2api credential or transmit that user key to another backend.
  if (input.apiKeyOverride !== undefined) return null
  const config = resolveSub2ApiProvider(input.provider)
  if (!config.enabled) return null
  if (!config.configured) return mark(openAIError(config.error ?? 'sub2api is not configured.', 501, 'provider_not_configured'), 0)
  if (input.signal?.aborted) return cancelled(0)
  let upstream: Response
  try {
    // One fetch is one attempt. No retries or redirects inside the connector;
    // the existing gateway remains responsible for routing and authorization.
    upstream = await fetch(`${config.baseUrl}/${input.endpointPath}`, {
      method: 'POST', redirect: 'error', signal: input.signal,
      headers: { authorization: `Bearer ${config.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify(input.body),
    })
  } catch {
    if (input.signal?.aborted) return cancelled(1)
    const response = openAIError('sub2api upstream request failed.', 502, 'upstream_error')
    response.headers.set('x-provider-error-type', 'provider_unavailable')
    return mark(response, 1)
  }
  if (upstream.status >= 300 && upstream.status < 400) {
    await upstream.body?.cancel().catch(() => undefined)
    return mark(openAIError('sub2api redirects are not allowed.', 502, 'upstream_redirect_rejected'), 1)
  }
  // Dynamic import avoids a module-initialization cycle with the OpenAI entry
  // points, which also call this connector for Responses and Embeddings.
  const { normalizeOpenAICompatibleUpstreamResponse } = await import('#/lib/ai/providers/openai.server')
  const response = await normalizeOpenAICompatibleUpstreamResponse({ upstream, attempts: 1, providerName: 'sub2api' })
  return mark(response, 1)
}
function mark(response: Response, attempts: number) {
  response.headers.set('x-gateway-core', 'sub2api')
  response.headers.set('x-provider-attempts', String(attempts))
  return response
}
function cancelled(attempts: number) {
  return mark(openAIError('Request cancelled.', 499, 'request_cancelled', 'api_error'), attempts)
}
