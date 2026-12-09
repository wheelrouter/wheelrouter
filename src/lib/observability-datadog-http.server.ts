import type { ObservabilityTraceEvent } from '#/lib/observability-delivery.server'
import type { ObservabilityDatadogHttpTarget } from '#/lib/observability-destinations.server'
import {
  postPublicWebhook,
  type WebhookEgressDependencies,
} from '#/lib/observability-webhook-egress.server'

type DatadogHttpConfig = {
  apiKey: string
  endpoint: string
}

const datadogIntakeHosts = new Set([
  'http-intake.logs.ap1.datadoghq.com',
  'http-intake.logs.ap2.datadoghq.com',
  'http-intake.logs.datadoghq.com',
  'http-intake.logs.datadoghq.eu',
  'http-intake.logs.ddog-gov.com',
  'http-intake.logs.us3.datadoghq.com',
  'http-intake.logs.us5.datadoghq.com',
])

const placeholderApiKey =
  /(?:change-?me|example|fixme|pending|placeholder|replace-(?:me|with)|todo|tbd)/i

export class DatadogHttpConfigError extends Error {
  readonly code = 'config_rejected'

  constructor() {
    super('Datadog HTTP configuration was rejected.')
    this.name = 'DatadogHttpConfigError'
  }
}

/**
 * Validates the decrypted value obtained from encrypted destination storage.
 * The boolean result intentionally exposes neither the endpoint nor API key.
 */
export function isValidDatadogHttpConfig(input: unknown): boolean {
  return parseDatadogHttpConfig(input) !== null
}

export function buildDatadogLogsPayload(
  target: Pick<ObservabilityDatadogHttpTarget, 'id' | 'privacyMode'>,
  event: ObservabilityTraceEvent,
  observedAt: Date = new Date(),
) {
  const timestamp = observedAt.getTime()
  if (!Number.isFinite(timestamp)) {
    throw new TypeError('Observed time must be a valid date.')
  }

  return [
    {
      ai_gateway: {
        api_key_hash: target.privacyMode ? null : (event.apiKeyHash ?? null),
        api_key_name: target.privacyMode ? null : (event.apiKeyName ?? null),
        cost_micro_usd: event.costMicroUsd,
        destination_id: target.id,
        generation_id: event.generationId,
        latency_ms: event.latencyMs,
        model: event.model,
        provider: event.provider,
        status_code: event.statusCode,
        streamed: event.streamed,
        usage: {
          completion_tokens: event.completionTokens ?? null,
          prompt_tokens: event.promptTokens ?? null,
          total_tokens: event.totalTokens ?? null,
        },
      },
      ddsource: 'ai-gateway',
      message: 'gateway.usage',
      service: 'ai-gateway',
      status: 'info',
      timestamp: Math.trunc(timestamp),
    },
  ]
}

export async function postDatadogUsageEvent(
  target: ObservabilityDatadogHttpTarget,
  event: ObservabilityTraceEvent,
  signal: AbortSignal,
  dependencies?: WebhookEgressDependencies,
): Promise<void> {
  const apiKey = Object.entries(target.headers).find(
    ([name]) => name.toLowerCase() === 'dd-api-key',
  )?.[1]
  const config = parseDatadogHttpConfig({
    api_key: apiKey,
    endpoint: target.endpoint,
  })
  if (!config) throw new DatadogHttpConfigError()

  await postPublicWebhook(
    {
      body: JSON.stringify(buildDatadogLogsPayload(target, event)),
      headers: {
        'content-type': 'application/json',
        'dd-api-key': config.apiKey,
        'user-agent': 'ai-gateway-observability-datadog/1',
      },
      signal,
      url: config.endpoint,
    },
    dependencies,
  )
}

function parseDatadogHttpConfig(input: unknown): DatadogHttpConfig | null {
  if (!isRecord(input)) return null
  if (
    Object.keys(input).some(
      (key) => key !== 'api_key' && key !== 'endpoint',
    )
  ) {
    return null
  }

  const apiKey = typeof input.api_key === 'string' ? input.api_key.trim() : ''
  if (
    apiKey.length < 32 ||
    apiKey.length > 128 ||
    !/^[A-Za-z0-9_-]+$/.test(apiKey) ||
    placeholderApiKey.test(apiKey)
  ) {
    return null
  }

  if (typeof input.endpoint !== 'string') return null
  const endpoint = input.endpoint.trim()
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return null
  }

  if (
    url.protocol !== 'https:' ||
    (url.port !== '' && url.port !== '443') ||
    url.username !== '' ||
    url.password !== '' ||
    url.search !== '' ||
    url.hash !== '' ||
    url.pathname !== '/api/v2/logs' ||
    !datadogIntakeHosts.has(url.hostname.toLowerCase())
  ) {
    return null
  }

  return { apiKey, endpoint: url.href }
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}
