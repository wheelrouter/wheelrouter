import type { ObservabilityTraceEvent } from '#/lib/observability-delivery.server'
import type { ObservabilityPosthogHttpTarget } from '#/lib/observability-destinations.server'
import {
  postPublicWebhook,
  type WebhookEgressDependencies,
} from '#/lib/observability-webhook-egress.server'

type PostHogHttpConfig = {
  endpoint: string
  projectKey: string
}

const postHogCloudHosts = new Set(['eu.i.posthog.com', 'us.i.posthog.com'])
const placeholderProjectKey =
  /(?:change-?me|example|fixme|pending|placeholder|replace-(?:me|with)|todo|tbd)/i

export class PostHogHttpConfigError extends Error {
  readonly code = 'config_rejected'

  constructor() {
    super('PostHog HTTP configuration was rejected.')
    this.name = 'PostHogHttpConfigError'
  }
}

/** Validate decrypted destination configuration without reading accessors. */
export function isValidPosthogHttpConfig(input: unknown): boolean {
  return parsePostHogHttpConfig(input) !== null
}

export function buildPosthogBatchPayload(
  target: Pick<
    ObservabilityPosthogHttpTarget,
    'id' | 'privacyMode' | 'projectKey'
  >,
  event: ObservabilityTraceEvent,
  observedAt: Date = new Date(),
) {
  const timestamp = observedAt.getTime()
  if (!Number.isFinite(timestamp)) {
    throw new TypeError('Observed time must be a valid date.')
  }

  const properties: Record<string, boolean | number | string | null> = {
    cost_micro_usd: event.costMicroUsd,
    destination_id: target.id,
    distinct_id: `destination:${target.id}`,
    generation_id: event.generationId,
    latency_ms: event.latencyMs,
    model: event.model,
    prompt_tokens: event.promptTokens ?? null,
    completion_tokens: event.completionTokens ?? null,
    provider: event.provider,
    service: 'ai-gateway',
    status_code: event.statusCode,
    streamed: event.streamed,
    total_tokens: event.totalTokens ?? null,
  }
  if (!target.privacyMode) {
    properties.api_key_hash = event.apiKeyHash ?? null
    properties.api_key_name = event.apiKeyName ?? null
  }

  return {
    api_key: target.projectKey,
    batch: [
      {
        event: 'gateway.usage',
        properties,
        timestamp: new Date(Math.trunc(timestamp)).toISOString(),
      },
    ],
  }
}

export async function postPosthogUsageEvent(
  target: ObservabilityPosthogHttpTarget,
  event: ObservabilityTraceEvent,
  signal: AbortSignal,
  dependencies?: WebhookEgressDependencies,
): Promise<void> {
  const config = parsePostHogHttpConfig({
    endpoint: target.endpoint,
    projectKey: target.projectKey,
  })
  if (!config) throw new PostHogHttpConfigError()

  await postPublicWebhook(
    {
      body: JSON.stringify(
        buildPosthogBatchPayload(
          { ...target, projectKey: config.projectKey },
          event,
        ),
      ),
      headers: {
        'content-type': 'application/json',
        'user-agent': 'ai-gateway-observability-posthog/1',
      },
      signal,
      url: config.endpoint,
    },
    dependencies,
  )
}

function parsePostHogHttpConfig(input: unknown): PostHogHttpConfig | null {
  if (!isPlainDataRecord(input, ['endpoint', 'projectKey'])) return null

  const endpoint = input.endpoint
  const projectKey = input.projectKey
  if (
    typeof projectKey !== 'string' ||
    projectKey.length < 20 ||
    projectKey.length > 256 ||
    !/^phc_[A-Za-z0-9_-]+$/.test(projectKey) ||
    placeholderProjectKey.test(projectKey)
  ) {
    return null
  }

  if (typeof endpoint !== 'string' || endpoint.trim() !== endpoint) return null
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
    url.pathname !== '/batch/' ||
    !postHogCloudHosts.has(url.hostname.toLowerCase())
  ) {
    return null
  }

  return { endpoint: url.href, projectKey }
}

function isPlainDataRecord(
  input: unknown,
  expectedKeys: ReadonlyArray<string>,
): input is Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return false
  }
  const prototype = Object.getPrototypeOf(input)
  if (prototype !== Object.prototype && prototype !== null) return false

  const descriptors = Object.getOwnPropertyDescriptors(input)
  const keys = Object.keys(descriptors)
  if (
    keys.length !== expectedKeys.length ||
    expectedKeys.some((key) => !Object.hasOwn(descriptors, key))
  ) {
    return false
  }
  return keys.every((key) => {
    const descriptor = descriptors[key]
    return descriptor !== undefined && 'value' in descriptor
  })
}
