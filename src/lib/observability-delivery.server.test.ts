import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  ObservabilityDatadogHttpTarget,
  ObservabilityGrafanaHttpTarget,
  ObservabilityNewRelicHttpTarget,
  ObservabilityOtlpHttpTarget,
  ObservabilityPosthogHttpTarget,
  ObservabilityWebhookTarget,
} from '#/lib/observability-destinations.server'
import {
  buildWebhookPayload,
  deliverObservabilityTraceEvent,
  type ObservabilityTraceEvent,
} from '#/lib/observability-delivery.server'

const boundary = vi.hoisted(() => ({
  history: vi.fn(),
  listDatadog: vi.fn(),
  listGrafana: vi.fn(),
  listNewRelic: vi.fn(),
  listOtlp: vi.fn(),
  listPosthog: vi.fn(),
  listWebhooks: vi.fn(),
  postDatadog: vi.fn(),
  postGrafana: vi.fn(),
  postNewRelic: vi.fn(),
  postOtlp: vi.fn(),
  postPosthog: vi.fn(),
  post: vi.fn(),
  record: vi.fn(),
}))
vi.mock('#/lib/observability-destinations.server', () => ({
  listEnabledDatadogHttpDestinationsForRuntime: boundary.listDatadog,
  listEnabledGrafanaHttpDestinationsForRuntime: boundary.listGrafana,
  listEnabledNewRelicHttpDestinationsForRuntime: boundary.listNewRelic,
  listEnabledOtlpHttpDestinationsForRuntime: boundary.listOtlp,
  listEnabledPosthogHttpDestinationsForRuntime: boundary.listPosthog,
  listEnabledWebhookDestinationsForRuntime: boundary.listWebhooks,
  recordObservabilityDestinationDelivery: boundary.record,
}))
vi.mock('#/lib/observability-datadog-http.server', () => ({
  postDatadogUsageEvent: boundary.postDatadog,
}))
vi.mock('#/lib/observability-grafana-http.server', () => ({
  postGrafanaUsageEvent: boundary.postGrafana,
}))
vi.mock('#/lib/observability-newrelic-http.server', () => ({
  postNewRelicUsageEvent: boundary.postNewRelic,
}))
vi.mock('#/lib/observability-otlp-http.server', () => ({
  postOtlpUsageEvent: boundary.postOtlp,
}))
vi.mock('#/lib/observability-posthog-http.server', () => ({
  postPosthogUsageEvent: boundary.postPosthog,
}))
vi.mock('#/lib/observability-webhook-egress.server', () => ({
  postPublicWebhook: boundary.post,
}))
vi.mock('#/lib/observability-delivery-history.server', () => ({
  recordObservabilityDeliveryHistory: boundary.history,
}))

const baseTarget: ObservabilityWebhookTarget = {
  apiKeyHashes: null,
  headers: {},
  id: 'dest_1',
  name: 'Prod webhook',
  privacyMode: false,
  samplingRatePpm: 1_000_000,
  signingSecret: null,
  url: 'https://example.test/hook',
}

const baseOtlpTarget: ObservabilityOtlpHttpTarget = {
  apiKeyHashes: null,
  endpoint: 'https://collector.example.test/v1/logs',
  headers: { authorization: 'Bearer collector-secret' },
  id: 'otlp_1',
  name: 'OTLP collector',
  privacyMode: false,
  samplingRatePpm: 1_000_000,
}

const baseDatadogTarget: ObservabilityDatadogHttpTarget = {
  apiKeyHashes: null,
  endpoint: 'https://http-intake.logs.datadoghq.com/api/v2/logs',
  headers: {'DD-API-KEY': '0123456789abcdef0123456789abcdef'},
  id: 'datadog_1',
  name: 'Datadog',
  privacyMode: true,
  samplingRatePpm: 1_000_000,
}

const baseNewRelicTarget: ObservabilityNewRelicHttpTarget = {
  apiKeyHashes: null,
  endpoint: 'https://log-api.newrelic.com/log/v1',
  headers: { 'Api-Key': 'new-relic-secret-fixture' },
  id: 'newrelic_1',
  name: 'New Relic',
  privacyMode: true,
  samplingRatePpm: 1_000_000,
}

const baseGrafanaTarget: ObservabilityGrafanaHttpTarget = {
  apiKeyHashes: null,
  endpoint: 'https://otlp-gateway-prod-us-east-0.grafana.net/otlp/v1/logs',
  headers: { Authorization: 'Basic MTIzNDU2OmZpeHR1cmUtdG9rZW4=' },
  id: 'grafana_1',
  name: 'Grafana Cloud',
  privacyMode: true,
  samplingRatePpm: 1_000_000,
}

const basePosthogTarget: ObservabilityPosthogHttpTarget = {
  apiKeyHashes: null,
  endpoint: 'https://us.i.posthog.com/batch/',
  id: 'posthog_1',
  name: 'PostHog Cloud',
  privacyMode: true,
  projectKey: 'phc_0123456789abcdef0123456789',
  samplingRatePpm: 1_000_000,
}

const baseEvent: ObservabilityTraceEvent = {
  apiKeyHash: 'hash_abc',
  apiKeyName: 'prod key',
  completionTokens: 12,
  costMicroUsd: 3400,
  generationId: 'gen_1',
  latencyMs: 250,
  model: 'openai/gpt-4.1-mini',
  promptTokens: 8,
  provider: 'openai',
  statusCode: 200,
  streamed: false,
  totalTokens: 20,
}

beforeEach(() => {
  vi.clearAllMocks()
  boundary.listWebhooks.mockResolvedValue([baseTarget])
  boundary.listOtlp.mockResolvedValue([])
  boundary.listDatadog.mockResolvedValue([])
  boundary.listGrafana.mockResolvedValue([])
  boundary.listNewRelic.mockResolvedValue([])
  boundary.listPosthog.mockResolvedValue([])
  boundary.postOtlp.mockResolvedValue(undefined)
  boundary.postDatadog.mockResolvedValue(undefined)
  boundary.postGrafana.mockResolvedValue(undefined)
  boundary.postNewRelic.mockResolvedValue(undefined)
  boundary.postPosthog.mockResolvedValue(undefined)
  boundary.post.mockResolvedValue(undefined)
  boundary.record.mockResolvedValue(undefined)
  boundary.history.mockResolvedValue(undefined)
})

afterEach(() => vi.restoreAllMocks())

describe('observability webhook payload', () => {
  it('emits metadata-only trace fields and never prompt/completion content', () => {
    const payload = buildWebhookPayload(baseTarget, baseEvent)
    expect(payload).toMatchObject({
      type: 'gateway.usage',
      destination_id: 'dest_1',
      generation_id: 'gen_1',
      api_key_hash: 'hash_abc',
      model: 'openai/gpt-4.1-mini',
      provider: 'openai',
      status_code: 200,
      cost_micro_usd: 3400,
      usage: { prompt_tokens: 8, completion_tokens: 12, total_tokens: 20 },
    })
    // Guard against accidental content leakage.
    expect(JSON.stringify(payload)).not.toContain('messages')
    expect(JSON.stringify(payload)).not.toContain('content')
  })

  it('strips api-key fingerprint when privacy_mode is enabled', () => {
    const payload = buildWebhookPayload(
      { ...baseTarget, privacyMode: true },
      baseEvent,
    )
    expect(payload.api_key_hash).toBeNull()
    expect(payload.api_key_name).toBeNull()
  })
})

describe('observability webhook delivery health', () => {
  const input = {
    event: baseEvent,
    userId: 'user_1',
    workspaceId: 'workspace_1',
  }

  it('records a successful delivery without an error code', async () => {
    await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({
      attempted: 1,
    })

    expect(boundary.record).toHaveBeenCalledWith({
      destinationId: 'dest_1',
      status: 'delivered',
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
    expect(boundary.history).toHaveBeenCalledWith({
      attemptCount: 1,
      destinationId: 'dest_1',
      status: 'delivered',
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
  })

  it('delivers unsigned webhooks without signature headers', async () => {
    await deliverObservabilityTraceEvent(input)

    expect(boundary.post).toHaveBeenCalledWith(
      expect.objectContaining({
        body: JSON.stringify(buildWebhookPayload(baseTarget, baseEvent)),
        headers: {
          'content-type': 'application/json',
          'user-agent': 'ai-gateway-observability/1',
        },
      }),
    )
  })

  it('delivers mixed webhook and OTLP targets and counts both kinds', async () => {
    boundary.listOtlp.mockResolvedValue([baseOtlpTarget])

    await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({
      attempted: 2,
    })

    expect(boundary.post).toHaveBeenCalledOnce()
    expect(boundary.postOtlp).toHaveBeenCalledOnce()
    expect(boundary.postOtlp).toHaveBeenCalledWith(
      baseOtlpTarget,
      baseEvent,
      expect.any(AbortSignal),
    )
    expect(boundary.record).toHaveBeenCalledWith(
      expect.objectContaining({ destinationId: 'dest_1' }),
    )
    expect(boundary.record).toHaveBeenCalledWith(
      expect.objectContaining({ destinationId: 'otlp_1' }),
    )
    expect(boundary.history).toHaveBeenCalledTimes(2)
  })

  it('delivers Datadog targets through the dedicated safe adapter', async () => {
    boundary.listWebhooks.mockResolvedValue([])
    boundary.listDatadog.mockResolvedValue([baseDatadogTarget])

    await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({
      attempted: 1,
    })

    expect(boundary.postDatadog).toHaveBeenCalledWith(
      baseDatadogTarget,
      baseEvent,
      expect.any(AbortSignal),
    )
    expect(boundary.record).toHaveBeenCalledWith(
      expect.objectContaining({destinationId: 'datadog_1'}),
    )
  })

  it('delivers mixed webhook, OTLP, Datadog, New Relic, Grafana, and PostHog targets independently', async () => {
    boundary.listOtlp.mockResolvedValue([baseOtlpTarget])
    boundary.listDatadog.mockResolvedValue([baseDatadogTarget])
    boundary.listNewRelic.mockResolvedValue([baseNewRelicTarget])
    boundary.listGrafana.mockResolvedValue([baseGrafanaTarget])
    boundary.listPosthog.mockResolvedValue([basePosthogTarget])

    await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({
      attempted: 6,
    })

    expect(boundary.post).toHaveBeenCalledOnce()
    expect(boundary.postOtlp).toHaveBeenCalledWith(
      baseOtlpTarget,
      baseEvent,
      expect.any(AbortSignal),
    )
    expect(boundary.postDatadog).toHaveBeenCalledWith(
      baseDatadogTarget,
      baseEvent,
      expect.any(AbortSignal),
    )
    expect(boundary.postNewRelic).toHaveBeenCalledWith(
      baseNewRelicTarget,
      baseEvent,
      expect.any(AbortSignal),
    )
    expect(boundary.postGrafana).toHaveBeenCalledWith(
      baseGrafanaTarget,
      baseEvent,
      expect.any(AbortSignal),
    )
    expect(boundary.postPosthog).toHaveBeenCalledWith(
      basePosthogTarget,
      baseEvent,
      expect.any(AbortSignal),
    )
    expect(boundary.record).toHaveBeenCalledTimes(6)
    expect(boundary.history).toHaveBeenCalledTimes(6)
  })

  it('keeps other adapters available when PostHog lookup fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    boundary.listPosthog.mockRejectedValue(new Error('private PostHog project key'))

    await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({ attempted: 1 })
    expect(boundary.post).toHaveBeenCalledOnce()
    expect(boundary.postPosthog).not.toHaveBeenCalled()
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private PostHog project key')
  })

  it('retries PostHog failures and records only safe bounded metadata', async () => {
    vi.useFakeTimers()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    boundary.listWebhooks.mockResolvedValue([])
    boundary.listPosthog.mockResolvedValue([basePosthogTarget])
    boundary.postPosthog.mockRejectedValue({
      code: 'transport_failed',
      message: `${basePosthogTarget.endpoint} ${basePosthogTarget.projectKey} ${baseEvent.generationId}`,
    })

    const delivery = deliverObservabilityTraceEvent(input)
    await vi.runAllTimersAsync()
    await expect(delivery).resolves.toEqual({ attempted: 1 })
    expect(boundary.postPosthog).toHaveBeenCalledTimes(3)
    expect(boundary.history).toHaveBeenCalledWith({
      attemptCount: 3,
      destinationId: 'posthog_1',
      errorCode: 'network',
      status: 'failed',
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
    expect(warn).toHaveBeenCalledWith('Observability PostHog delivery failed (non-fatal).')
    const recorded = JSON.stringify([
      boundary.record.mock.calls,
      boundary.history.mock.calls,
      warn.mock.calls,
    ])
    expect(recorded).not.toContain(basePosthogTarget.endpoint)
    expect(recorded).not.toContain(basePosthogTarget.projectKey)
    expect(recorded).not.toContain(baseEvent.generationId)
    vi.useRealTimers()
  })

  it('keeps other adapters available when Grafana lookup fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    boundary.listGrafana.mockRejectedValue(new Error('private Grafana lookup'))

    await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({ attempted: 1 })
    expect(boundary.post).toHaveBeenCalledOnce()
    expect(boundary.postGrafana).not.toHaveBeenCalled()
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private Grafana lookup')
  })

  it('records successful Grafana delivery without sensitive metadata', async () => {
    boundary.listWebhooks.mockResolvedValue([])
    boundary.listGrafana.mockResolvedValue([baseGrafanaTarget])

    await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({ attempted: 1 })
    expect(boundary.postGrafana).toHaveBeenCalledWith(
      baseGrafanaTarget,
      baseEvent,
      expect.any(AbortSignal),
    )
    expect(boundary.history).toHaveBeenCalledWith({
      attemptCount: 1,
      destinationId: 'grafana_1',
      status: 'delivered',
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
    expect(JSON.stringify(boundary.history.mock.calls)).not.toContain('fixture-token')
  })

  it('retries Grafana failures and records one safe final failure', async () => {
    vi.useFakeTimers()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    boundary.listWebhooks.mockResolvedValue([])
    boundary.listGrafana.mockResolvedValue([baseGrafanaTarget])
    boundary.postGrafana.mockRejectedValue({ code: 'transport_failed', message: 'private Grafana failure' })

    const delivery = deliverObservabilityTraceEvent(input)
    await vi.runAllTimersAsync()
    await expect(delivery).resolves.toEqual({ attempted: 1 })
    expect(boundary.postGrafana).toHaveBeenCalledTimes(3)
    expect(boundary.history).toHaveBeenCalledWith({
      attemptCount: 3,
      destinationId: 'grafana_1',
      errorCode: 'network',
      status: 'failed',
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
    expect(warn).toHaveBeenCalledWith('Observability Grafana delivery failed (non-fatal).')
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private Grafana failure')
    vi.useRealTimers()
  })

  it('keeps other delivery adapters available when New Relic lookup fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    boundary.listNewRelic.mockRejectedValue(
      new Error('new relic lookup secret fixture'),
    )

    await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({
      attempted: 1,
    })

    expect(boundary.post).toHaveBeenCalledOnce()
    expect(boundary.postNewRelic).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith(
      'Observability destination lookup failed; skipping delivery.',
    )
    expect(JSON.stringify(warn.mock.calls)).not.toContain(
      'new relic lookup secret fixture',
    )
  })

  it('records successful New Relic delivery with bounded history metadata', async () => {
    boundary.listWebhooks.mockResolvedValue([])
    boundary.listNewRelic.mockResolvedValue([baseNewRelicTarget])

    await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({
      attempted: 1,
    })

    expect(boundary.postNewRelic).toHaveBeenCalledWith(
      baseNewRelicTarget,
      baseEvent,
      expect.any(AbortSignal),
    )
    expect(boundary.record).toHaveBeenCalledWith({
      destinationId: 'newrelic_1',
      status: 'delivered',
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
    expect(boundary.history).toHaveBeenCalledWith({
      attemptCount: 1,
      destinationId: 'newrelic_1',
      status: 'delivered',
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
    const recorded = JSON.stringify(boundary.history.mock.calls)
    expect(recorded).not.toContain(baseNewRelicTarget.endpoint)
    expect(recorded).not.toContain('new-relic-secret-fixture')
    expect(recorded).not.toContain(baseEvent.generationId)
  })

  it('retries New Relic failures and records one safe final failure', async () => {
    vi.useFakeTimers()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    boundary.listWebhooks.mockResolvedValue([])
    boundary.listNewRelic.mockResolvedValue([baseNewRelicTarget])
    boundary.postNewRelic.mockRejectedValue({
      code: 'transport_failed',
      message: `${baseNewRelicTarget.endpoint} new-relic-secret-fixture ${baseEvent.generationId}`,
    })

    const delivery = deliverObservabilityTraceEvent(input)
    await vi.runAllTimersAsync()
    await expect(delivery).resolves.toEqual({ attempted: 1 })

    expect(boundary.postNewRelic).toHaveBeenCalledTimes(3)
    expect(boundary.record).toHaveBeenCalledOnce()
    expect(boundary.record).toHaveBeenCalledWith({
      destinationId: 'newrelic_1',
      errorCode: 'network',
      status: 'failed',
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
    expect(boundary.history).toHaveBeenCalledOnce()
    expect(boundary.history).toHaveBeenCalledWith({
      attemptCount: 3,
      destinationId: 'newrelic_1',
      errorCode: 'network',
      status: 'failed',
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
    expect(warn).toHaveBeenCalledWith(
      'Observability New Relic delivery failed (non-fatal).',
    )
    const warnings = JSON.stringify(warn.mock.calls)
    expect(warnings).not.toContain(baseNewRelicTarget.endpoint)
    expect(warnings).not.toContain('new-relic-secret-fixture')
    expect(warnings).not.toContain(baseEvent.generationId)
    vi.useRealTimers()
  })

  it('applies API-key scope, sampling, and privacy metadata to OTLP targets', async () => {
    boundary.listWebhooks.mockResolvedValue([])
    boundary.listOtlp.mockResolvedValue([
      {
        ...baseOtlpTarget,
        apiKeyHashes: ['another-key'],
        id: 'scope-mismatch',
      },
      { ...baseOtlpTarget, id: 'sampled-out', samplingRatePpm: 0 },
      { ...baseOtlpTarget, id: 'accepted', privacyMode: true },
    ])

    await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({
      attempted: 1,
    })

    expect(boundary.postOtlp).toHaveBeenCalledOnce()
    expect(boundary.postOtlp).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'accepted', privacyMode: true }),
      baseEvent,
      expect.any(AbortSignal),
    )
  })

  it('keeps webhook delivery available when OTLP lookup fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    boundary.listOtlp.mockRejectedValue(new Error('secret lookup fixture'))

    await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({
      attempted: 1,
    })

    expect(boundary.post).toHaveBeenCalledOnce()
    expect(boundary.postOtlp).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith(
      'Observability destination lookup failed; skipping delivery.',
    )
    expect(JSON.stringify(warn.mock.calls)).not.toContain(
      'secret lookup fixture',
    )
  })

  it('retries OTLP failures and records one safe final outcome', async () => {
    vi.useFakeTimers()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    boundary.listWebhooks.mockResolvedValue([])
    boundary.listOtlp.mockResolvedValue([baseOtlpTarget])
    boundary.postOtlp.mockRejectedValue({
      code: 'transport_failed',
      message: `${baseOtlpTarget.endpoint} collector-secret ${baseEvent.generationId}`,
    })

    const delivery = deliverObservabilityTraceEvent(input)
    await vi.runAllTimersAsync()
    await expect(delivery).resolves.toEqual({ attempted: 1 })

    expect(boundary.postOtlp).toHaveBeenCalledTimes(3)
    expect(boundary.record).toHaveBeenCalledOnce()
    expect(boundary.record).toHaveBeenCalledWith({
      destinationId: 'otlp_1',
      errorCode: 'network',
      status: 'failed',
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
    expect(boundary.history).toHaveBeenCalledWith({
      attemptCount: 3,
      destinationId: 'otlp_1',
      errorCode: 'network',
      status: 'failed',
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
    expect(warn).toHaveBeenCalledWith(
      'Observability OTLP delivery failed (non-fatal).',
    )
    const warnings = JSON.stringify(warn.mock.calls)
    expect(warnings).not.toContain(baseOtlpTarget.endpoint)
    expect(warnings).not.toContain('collector-secret')
    expect(warnings).not.toContain(baseEvent.generationId)
    vi.useRealTimers()
  })

  it('signs the serialized body with an integer Unix timestamp', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2023-11-14T22:13:20.999Z'))
    boundary.listWebhooks.mockResolvedValue([
      { ...baseTarget, signingSecret: 'test-secret' },
    ])
    const expectedBody = JSON.stringify(
      buildWebhookPayload(baseTarget, baseEvent),
    )
    const stringify = vi.spyOn(JSON, 'stringify')

    await deliverObservabilityTraceEvent(input)

    expect(stringify).toHaveBeenCalledTimes(1)
    expect(boundary.post).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expectedBody,
        headers: expect.objectContaining({
          'x-ai-gateway-timestamp': '1700000000',
          'x-ai-gateway-signature':
            'v1=1822e3fa17a8bc708b1859271270d1ab24101df6b9ba35fe13e4e8106f99799e',
        }),
      }),
    )
    vi.useRealTimers()
  })

  it('prevents custom headers from spoofing reserved delivery headers', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2023-11-14T22:13:20.999Z'))
    boundary.listWebhooks.mockResolvedValue([
      {
        ...baseTarget,
        signingSecret: 'test-secret',
        headers: {
          'Content-Type': 'text/plain',
          'USER-AGENT': 'spoofed-agent',
          'X-AI-Gateway-Signature': 'v1=spoofed',
          'x-ai-gateway-timestamp': '1',
          'x-custom': 'retained',
        },
      },
    ])

    await deliverObservabilityTraceEvent(input)

    expect(boundary.post).toHaveBeenCalledWith(
      expect.objectContaining({
        headers: {
          'content-type': 'application/json',
          'user-agent': 'ai-gateway-observability/1',
          'x-ai-gateway-signature':
            'v1=1822e3fa17a8bc708b1859271270d1ab24101df6b9ba35fe13e4e8106f99799e',
          'x-ai-gateway-timestamp': '1700000000',
          'x-custom': 'retained',
        },
      }),
    )
    vi.useRealTimers()
  })

  it('retries transient failures with bounded backoff and records only the final success', async () => {
    vi.useFakeTimers()
    boundary.post
      .mockRejectedValueOnce({ code: 'transport_failed' })
      .mockRejectedValueOnce({ code: 'http_rejected', status: 429 })
      .mockResolvedValueOnce(undefined)

    const delivery = deliverObservabilityTraceEvent(input)
    await vi.runAllTimersAsync()
    await expect(delivery).resolves.toEqual({ attempted: 1 })

    expect(boundary.post).toHaveBeenCalledTimes(3)
    expect(boundary.record).toHaveBeenCalledTimes(1)
    expect(boundary.record).toHaveBeenCalledWith({
      destinationId: 'dest_1',
      status: 'delivered',
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
    expect(boundary.history).toHaveBeenCalledTimes(1)
    expect(boundary.history).toHaveBeenCalledWith({
      attemptCount: 3,
      destinationId: 'dest_1',
      status: 'delivered',
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
    vi.useRealTimers()
  })

  it('does not retry permanent HTTP or destination-safety rejections', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    for (const error of [
      { code: 'http_rejected', status: 404 },
      { code: 'ssrf_rejected' },
      { code: 'dns_rejected' },
    ]) {
      boundary.post.mockRejectedValueOnce(error)
      await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({
        attempted: 1,
      })
    }

    expect(boundary.post).toHaveBeenCalledTimes(3)
    expect(boundary.record).toHaveBeenCalledTimes(3)
    expect(boundary.record).toHaveBeenCalledWith(
      expect.objectContaining({
        destinationId: 'dest_1',
        errorCode: 'rejected',
        status: 'failed',
      }),
    )
    expect(warn).toHaveBeenCalledTimes(3)
  })

  it('caps persistent transient failures at three attempts and records one final failure', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    boundary.post.mockRejectedValue({ code: 'transport_failed' })

    const delivery = deliverObservabilityTraceEvent(input)
    await vi.runAllTimersAsync()
    await expect(delivery).resolves.toEqual({ attempted: 1 })

    expect(boundary.post).toHaveBeenCalledTimes(3)
    expect(boundary.record).toHaveBeenCalledTimes(1)
    expect(boundary.record).toHaveBeenCalledWith(
      expect.objectContaining({
        errorCode: 'network',
        status: 'failed',
      }),
    )
    expect(boundary.history).toHaveBeenCalledTimes(1)
    expect(boundary.history).toHaveBeenCalledWith({
      attemptCount: 3,
      destinationId: 'dest_1',
      errorCode: 'network',
      status: 'failed',
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
    vi.useRealTimers()
  })

  it.each([
    ['timeout', new DOMException('fixture token', 'AbortError')],
    ['rejected', new Error('Webhook did not accept the event.')],
    [
      'network',
      Object.assign(new Error('fixture token'), { code: 'ECONNRESET' }),
    ],
    ['unknown', new Error('fixture token')],
  ] as const)(
    'classifies a %s failure without exposing error details',
    async (errorCode, error) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      boundary.post.mockRejectedValue(error)

      await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({
        attempted: 1,
      })

      expect(boundary.record).toHaveBeenCalledWith({
        destinationId: 'dest_1',
        errorCode,
        status: 'failed',
        userId: 'user_1',
        workspaceId: 'workspace_1',
      })
      expect(warn).toHaveBeenCalledWith(
        'Observability webhook delivery failed (non-fatal).',
      )
      expect(JSON.stringify(warn.mock.calls)).not.toContain('fixture token')
      expect(JSON.stringify(warn.mock.calls)).not.toContain(baseTarget.url)
    },
  )

  it('swallows health persistence failures on success and failure paths', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    boundary.record.mockRejectedValue(new Error('secret health store fixture'))

    await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({
      attempted: 1,
    })
    boundary.post.mockRejectedValueOnce(new Error('secret destination fixture'))
    await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({
      attempted: 1,
    })

    expect(boundary.record).toHaveBeenCalledTimes(2)
    expect(warn).toHaveBeenCalledWith(
      'Observability delivery health update failed (non-fatal).',
    )
    expect(JSON.stringify(warn.mock.calls)).not.toContain(
      'secret health store fixture',
    )
    expect(JSON.stringify(warn.mock.calls)).not.toContain(
      'secret destination fixture',
    )
  })

  it('records only bounded outcome metadata and never delivery content or secrets', async () => {
    boundary.listWebhooks.mockResolvedValue([
      {
        ...baseTarget,
        headers: { authorization: 'secret header fixture' },
        signingSecret: 'secret signing fixture',
      },
    ])

    await deliverObservabilityTraceEvent(input)

    expect(boundary.history).toHaveBeenCalledTimes(1)
    expect(boundary.history.mock.calls[0]?.[0]).toEqual({
      attemptCount: 1,
      destinationId: 'dest_1',
      status: 'delivered',
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
    const recorded = JSON.stringify(boundary.history.mock.calls)
    expect(recorded).not.toContain(baseTarget.url)
    expect(recorded).not.toContain('secret header fixture')
    expect(recorded).not.toContain('secret signing fixture')
    expect(recorded).not.toContain(baseEvent.generationId)
  })

  it('keeps delivery fail-open when history persistence fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    boundary.history.mockRejectedValue(
      new Error('secret history store fixture'),
    )

    await expect(deliverObservabilityTraceEvent(input)).resolves.toEqual({
      attempted: 1,
    })

    expect(boundary.record).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(
      'Observability delivery history persistence failed (non-fatal).',
    )
    expect(JSON.stringify(warn.mock.calls)).not.toContain(
      'secret history store fixture',
    )
  })
})
