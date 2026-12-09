import type { ObservabilityTraceEvent } from '#/lib/observability-delivery.server'
import type { ObservabilityGrafanaHttpTarget } from '#/lib/observability-destinations.server'
import { buildOtlpLogsPayload } from '#/lib/observability-otlp-http.server'
import {
  postPublicWebhook,
  type WebhookEgressDependencies,
} from '#/lib/observability-webhook-egress.server'

type GrafanaHttpConfig = {
  authorization: string
  endpoint: string
}

const grafanaOtlpHost =
  /^otlp-gateway-prod-[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.grafana\.net$/
const basicAuthorization = /^Basic ([A-Za-z0-9+/]+={0,2})$/
const placeholderCredential =
  /(?:change-?me|example|fixme|pending|placeholder|replace-(?:me|with)|todo|tbd)/i

export class GrafanaHttpConfigError extends Error {
  readonly code = 'config_rejected'

  constructor() {
    super('Grafana Cloud OTLP/HTTP configuration was rejected.')
    this.name = 'GrafanaHttpConfigError'
  }
}

/** Validate decrypted destination configuration without exposing its values. */
export function isValidGrafanaHttpConfig(input: unknown): boolean {
  return parseGrafanaHttpConfig(input) !== null
}

export function buildGrafanaLogsPayload(
  target: ObservabilityGrafanaHttpTarget,
  event: ObservabilityTraceEvent,
  observedAt: Date = new Date(),
) {
  return buildOtlpLogsPayload(target, event, observedAt)
}

export async function postGrafanaUsageEvent(
  target: ObservabilityGrafanaHttpTarget,
  event: ObservabilityTraceEvent,
  signal: AbortSignal,
  dependencies?: WebhookEgressDependencies,
): Promise<void> {
  const authorizationHeaders = Object.entries(target.headers).filter(
    ([name]) => name.toLowerCase() === 'authorization',
  )
  const config = parseGrafanaHttpConfig({
    authorization:
      authorizationHeaders.length === 1
        ? authorizationHeaders[0]?.[1]
        : undefined,
    endpoint: target.endpoint,
  })
  if (!config) throw new GrafanaHttpConfigError()

  await postPublicWebhook(
    {
      body: JSON.stringify(buildGrafanaLogsPayload(target, event)),
      headers: {
        authorization: config.authorization,
        'content-type': 'application/json',
        'user-agent': 'ai-gateway-observability-grafana/1',
      },
      signal,
      url: config.endpoint,
    },
    dependencies,
  )
}

function parseGrafanaHttpConfig(input: unknown): GrafanaHttpConfig | null {
  if (!isRecord(input)) return null
  if (
    Object.keys(input).some(
      (key) => key !== 'authorization' && key !== 'endpoint',
    )
  ) {
    return null
  }

  if (typeof input.authorization !== 'string') return null
  const authorization = input.authorization
  if (
    authorization.length < 16 ||
    authorization.length > 2_048 ||
    !/^[\x20-\x7e]+$/.test(authorization) ||
    placeholderCredential.test(authorization)
  ) {
    return null
  }
  const match = basicAuthorization.exec(authorization)
  const token = match?.[1]
  if (!token || token.length % 4 !== 0) return null

  let decoded: string
  try {
    decoded = atob(token)
  } catch {
    return null
  }
  const separator = decoded.indexOf(':')
  if (
    decoded.length < 8 ||
    decoded.length > 512 ||
    separator < 1 ||
    separator === decoded.length - 1 ||
    /[\u0000-\u001f\u007f]/.test(decoded) ||
    placeholderCredential.test(decoded)
  ) {
    return null
  }

  if (typeof input.endpoint !== 'string' || input.endpoint.trim() !== input.endpoint) {
    return null
  }
  let url: URL
  try {
    url = new URL(input.endpoint)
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
    url.pathname !== '/otlp/v1/logs' ||
    !grafanaOtlpHost.test(url.hostname)
  ) {
    return null
  }

  return { authorization, endpoint: url.href }
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}
