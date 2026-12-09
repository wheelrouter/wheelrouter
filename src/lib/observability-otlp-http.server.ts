import type { ObservabilityTraceEvent } from '#/lib/observability-delivery.server'
import type { ObservabilityOtlpHttpTarget } from '#/lib/observability-destinations.server'
import {
  postPublicWebhook,
  type WebhookEgressDependencies,
} from '#/lib/observability-webhook-egress.server'

type OtlpAnyValue =
  | { boolValue: boolean }
  | { intValue: string }
  | { stringValue: string }

type OtlpAttribute = {
  key: string
  value: OtlpAnyValue
}

const reservedHeaders = new Set(['content-type', 'user-agent'])

export function buildOtlpLogsPayload(
  target: ObservabilityOtlpHttpTarget,
  event: ObservabilityTraceEvent,
  observedAt: Date = new Date(),
) {
  const timeUnixNano = toUnixNano(observedAt)
  const attributes: Array<OtlpAttribute> = [
    stringAttribute('destination_id', target.id),
    stringAttribute('generation_id', event.generationId),
    stringAttribute('model', event.model),
    stringAttribute('provider', event.provider),
    intAttribute('status_code', event.statusCode),
    boolAttribute('streamed', event.streamed),
    intAttribute('latency_ms', event.latencyMs),
    intAttribute('cost_micro_usd', event.costMicroUsd),
    boolAttribute('privacy_mode', target.privacyMode),
  ]

  addOptionalInteger(attributes, 'prompt_tokens', event.promptTokens)
  addOptionalInteger(attributes, 'completion_tokens', event.completionTokens)
  addOptionalInteger(attributes, 'total_tokens', event.totalTokens)

  if (!target.privacyMode) {
    addOptionalString(attributes, 'api_key_hash', event.apiKeyHash)
    addOptionalString(attributes, 'api_key_name', event.apiKeyName)
  }

  return {
    resourceLogs: [
      {
        resource: {},
        scopeLogs: [
          {
            scope: {
              name: 'ai-gateway-observability-otlp',
              version: '1',
            },
            logRecords: [
              {
                timeUnixNano,
                observedTimeUnixNano: timeUnixNano,
                severityNumber: 9,
                severityText: 'INFO',
                body: { stringValue: 'gateway.usage' },
                attributes,
              },
            ],
          },
        ],
      },
    ],
  }
}

export async function postOtlpUsageEvent(
  target: ObservabilityOtlpHttpTarget,
  event: ObservabilityTraceEvent,
  signal: AbortSignal,
  dependencies?: WebhookEgressDependencies,
): Promise<void> {
  const headers = Object.fromEntries(
    Object.entries(target.headers).filter(
      ([name]) => !reservedHeaders.has(name.toLowerCase()),
    ),
  )
  headers['content-type'] = 'application/json'
  headers['user-agent'] = 'ai-gateway-observability-otlp/1'

  await postPublicWebhook(
    {
      body: JSON.stringify(buildOtlpLogsPayload(target, event)),
      headers,
      signal,
      url: target.endpoint,
    },
    dependencies,
  )
}

function toUnixNano(value: Date): string {
  const milliseconds = value.getTime()
  if (!Number.isFinite(milliseconds)) {
    throw new TypeError('Observed time must be a valid date.')
  }
  return (BigInt(Math.trunc(milliseconds)) * 1_000_000n).toString()
}

function stringAttribute(key: string, value: string): OtlpAttribute {
  return { key, value: { stringValue: value } }
}

function intAttribute(key: string, value: number): OtlpAttribute {
  return { key, value: { intValue: Math.trunc(value).toString() } }
}

function boolAttribute(key: string, value: boolean): OtlpAttribute {
  return { key, value: { boolValue: value } }
}

function addOptionalInteger(
  attributes: Array<OtlpAttribute>,
  key: string,
  value: number | null | undefined,
): void {
  if (value !== null && value !== undefined) {
    attributes.push(intAttribute(key, value))
  }
}

function addOptionalString(
  attributes: Array<OtlpAttribute>,
  key: string,
  value: string | null | undefined,
): void {
  if (value !== null && value !== undefined) {
    attributes.push(stringAttribute(key, value))
  }
}
