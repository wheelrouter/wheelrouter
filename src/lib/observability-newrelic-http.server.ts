import type { ObservabilityTraceEvent } from '#/lib/observability-delivery.server'
import type { ObservabilityNewRelicHttpTarget } from '#/lib/observability-destinations.server'
import {
  postPublicWebhook,
  type WebhookEgressDependencies,
} from '#/lib/observability-webhook-egress.server'

type NewRelicHttpConfig = {
  apiKey: string
  endpoint: string
}

const newRelicLogHosts = new Set([
  'log-api.eu.newrelic.com',
  'log-api.newrelic.com',
])
const placeholderApiKey =
  /(?:change-?me|example|fixme|pending|placeholder|replace-(?:me|with)|todo|tbd)/i

export class NewRelicHttpConfigError extends Error {
  readonly code = 'config_rejected'

  constructor() {
    super('New Relic HTTP configuration was rejected.')
    this.name = 'NewRelicHttpConfigError'
  }
}

/** Validate decrypted destination configuration without exposing its values. */
export function isValidNewRelicHttpConfig(input: unknown): boolean {
  return parseNewRelicHttpConfig(input) !== null
}

export function buildNewRelicLogsPayload(
  target: Pick<ObservabilityNewRelicHttpTarget, 'id' | 'privacyMode'>,
  event: ObservabilityTraceEvent,
  observedAt: Date = new Date(),
) {
  const timestamp = observedAt.getTime()
  if (!Number.isFinite(timestamp)) {
    throw new TypeError('Observed time must be a valid date.')
  }

  const attributes: Record<string, boolean | number | string | null> = {
    completion_tokens: event.completionTokens ?? null,
    cost_micro_usd: event.costMicroUsd,
    destination_id: target.id,
    generation_id: event.generationId,
    latency_ms: event.latencyMs,
    model: event.model,
    prompt_tokens: event.promptTokens ?? null,
    provider: event.provider,
    service: 'ai-gateway',
    status_code: event.statusCode,
    streamed: event.streamed,
    total_tokens: event.totalTokens ?? null,
  }
  if (!target.privacyMode) {
    attributes.api_key_hash = event.apiKeyHash ?? null
    attributes.api_key_name = event.apiKeyName ?? null
  }

  return [
    {
      message: 'gateway.usage',
      timestamp: Math.trunc(timestamp),
      attributes,
    },
  ]
}

export async function postNewRelicUsageEvent(
  target: ObservabilityNewRelicHttpTarget,
  event: ObservabilityTraceEvent,
  signal: AbortSignal,
  dependencies?: WebhookEgressDependencies,
): Promise<void> {
  const apiKey = Object.entries(target.headers).find(
    ([name]) => name.toLowerCase() === 'api-key',
  )?.[1]
  const config = parseNewRelicHttpConfig({
    api_key: apiKey,
    endpoint: target.endpoint,
  })
  if (!config) throw new NewRelicHttpConfigError()

  await postPublicWebhook(
    {
      body: JSON.stringify(buildNewRelicLogsPayload(target, event)),
      headers: {
        'Api-Key': config.apiKey,
        'content-type': 'application/json',
        'user-agent': 'ai-gateway-observability-newrelic/1',
      },
      signal,
      url: config.endpoint,
    },
    dependencies,
  )
}

function parseNewRelicHttpConfig(input: unknown): NewRelicHttpConfig | null {
  if (!isRecord(input)) return null
  if (
    Object.keys(input).some(
      (key) => key !== 'api_key' && key !== 'endpoint',
    )
  ) {
    return null
  }

  const rawApiKey = typeof input.api_key === 'string' ? input.api_key : ''
  const apiKey = rawApiKey.trim()
  if (
    apiKey !== rawApiKey ||
    apiKey.length < 16 ||
    apiKey.length > 512 ||
    !/^[\x21-\x7e]+$/.test(apiKey) ||
    placeholderApiKey.test(apiKey)
  ) {
    return null
  }

  if (typeof input.endpoint !== 'string') return null
  let url: URL
  try {
    url = new URL(input.endpoint.trim())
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
    url.pathname !== '/log/v1' ||
    !newRelicLogHosts.has(url.hostname.toLowerCase())
  ) {
    return null
  }

  return { apiKey, endpoint: url.href }
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}
