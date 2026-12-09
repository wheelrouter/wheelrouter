// Observability runtime delivery — slice 1 of N.
//
// Today observability destinations have full control-plane CRUD but no runtime
// delivery. This module orchestrates best-effort, non-blocking delivery of a
// per-request usage/trace event to every enabled webhook, OTLP/HTTP logs,
// Datadog, New Relic, Grafana Cloud, and PostHog Cloud destinations configured for the
// request's workspace.
//
// Design rules for this slice:
// - Fail-open: a broken, slow, or unreachable sink must NEVER affect the model
//   response. All delivery runs after the response is produced and every error
//   is swallowed (logged at warn, no secrets).
// - Provider-neutral: this lives outside gateway-core provider adapters and only
//   consumes already-normalized usage metadata.
// - Readiness-gated: delivery only happens when at least one enabled destination
//   has a validated runtime target. No destinations => no-op.
// - Privacy-aware: prompts/completions are never sent. Only metadata (model,
//   provider, token counts, cost, latency, status). `privacy_mode` further
//   strips the api-key hash. Per-key `api_key_hashes` filters scope delivery.
//
// Deferred to later slices: other destination types (langfuse, s3, ...).

import { scheduleBackgroundTask } from '#/lib/background-tasks.server'
import { recordObservabilityDeliveryHistory } from '#/lib/observability-delivery-history.server'
import {
  listEnabledDatadogHttpDestinationsForRuntime,
  listEnabledGrafanaHttpDestinationsForRuntime,
  listEnabledNewRelicHttpDestinationsForRuntime,
  listEnabledOtlpHttpDestinationsForRuntime,
  listEnabledPosthogHttpDestinationsForRuntime,
  listEnabledWebhookDestinationsForRuntime,
  recordObservabilityDestinationDelivery,
} from '#/lib/observability-destinations.server'
import { postDatadogUsageEvent } from '#/lib/observability-datadog-http.server'
import { postGrafanaUsageEvent } from '#/lib/observability-grafana-http.server'
import { postNewRelicUsageEvent } from '#/lib/observability-newrelic-http.server'
import { postOtlpUsageEvent } from '#/lib/observability-otlp-http.server'
import { postPosthogUsageEvent } from '#/lib/observability-posthog-http.server'
import { postPublicWebhook } from '#/lib/observability-webhook-egress.server'
import { signObservabilityWebhook as buildObservabilityWebhookSignatureHeaders } from '#/lib/observability-webhook-signing'
import {
  OBSERVABILITY_DELIVERY_MAX_ATTEMPTS,
  isRetryableObservabilityDeliveryError,
  observabilityRetryDelayMs,
} from '#/lib/observability-retry'
import type {
  ObservabilityDestinationDeliveryInput,
  ObservabilityDatadogHttpTarget,
  ObservabilityGrafanaHttpTarget,
  ObservabilityNewRelicHttpTarget,
  ObservabilityOtlpHttpTarget,
  ObservabilityPosthogHttpTarget,
  ObservabilityWebhookTarget,
} from '#/lib/observability-destinations.server'

const DELIVERY_TIMEOUT_MS = 2_000

export type ObservabilityTraceEvent = {
  apiKeyHash?: string | null
  apiKeyName?: string | null
  costMicroUsd: number
  generationId: string
  latencyMs: number
  model: string
  promptTokens?: number
  completionTokens?: number
  totalTokens?: number
  provider: string
  statusCode: number
  streamed: boolean
}

type DeliveryInput = {
  event: ObservabilityTraceEvent
  userId: string
  workspaceId: string | null
}

type RuntimeTarget =
  | { kind: 'datadog-http'; target: ObservabilityDatadogHttpTarget }
  | { kind: 'grafana-http'; target: ObservabilityGrafanaHttpTarget }
  | { kind: 'newrelic-http'; target: ObservabilityNewRelicHttpTarget }
  | { kind: 'otlp-http'; target: ObservabilityOtlpHttpTarget }
  | { kind: 'posthog-http'; target: ObservabilityPosthogHttpTarget }
  | { kind: 'webhook'; target: ObservabilityWebhookTarget }

/** Resolve DB-owned configuration before scheduling network-only work. */
export async function scheduleObservabilityTraceEvent(
  input: DeliveryInput,
): Promise<{ attempted: number }> {
  const targets = await applicableTargets(input)
  if (targets.length) {
    const event = { ...input.event }
    scheduleBackgroundTask(deliverToTargets(targets, event, input))
  }
  return { attempted: targets.length }
}

/** Explicitly awaited delivery for offline jobs and acceptance checks. */
export async function deliverObservabilityTraceEvent(
  input: DeliveryInput,
): Promise<{ attempted: number }> {
  const targets = await applicableTargets(input)
  await deliverToTargets(targets, input.event, input)
  return { attempted: targets.length }
}

async function applicableTargets(
  input: DeliveryInput,
): Promise<Array<RuntimeTarget>> {
  if (!input.workspaceId) return []
  const owner = { userId: input.userId, workspaceId: input.workspaceId }
  const [
    webhooks,
    otlpTargets,
    datadogTargets,
    newRelicTargets,
    grafanaTargets,
    posthogTargets,
  ] =
    await Promise.allSettled([
      listEnabledWebhookDestinationsForRuntime(owner),
      listEnabledOtlpHttpDestinationsForRuntime(owner),
      listEnabledDatadogHttpDestinationsForRuntime(owner),
      listEnabledNewRelicHttpDestinationsForRuntime(owner),
      listEnabledGrafanaHttpDestinationsForRuntime(owner),
      listEnabledPosthogHttpDestinationsForRuntime(owner),
    ])
  if (
    webhooks.status === 'rejected' ||
    otlpTargets.status === 'rejected' ||
    datadogTargets.status === 'rejected' ||
    newRelicTargets.status === 'rejected' ||
    grafanaTargets.status === 'rejected' ||
    posthogTargets.status === 'rejected'
  ) {
    console.warn('Observability destination lookup failed; skipping delivery.')
  }
  const cloneTarget = <
    T extends
      | ObservabilityWebhookTarget
      | ObservabilityOtlpHttpTarget
      | ObservabilityDatadogHttpTarget
      | ObservabilityNewRelicHttpTarget
      | ObservabilityGrafanaHttpTarget
      | ObservabilityPosthogHttpTarget,
  >(
    target: T,
  ): T =>
    ({
      ...target,
      ...('headers' in target ? { headers: { ...target.headers } } : {}),
      apiKeyHashes: target.apiKeyHashes ? [...target.apiKeyHashes] : null,
    }) as T
  return [
    ...(webhooks.status === 'fulfilled'
      ? webhooks.value
          .filter((target) => shouldDeliverToTarget(target, input.event))
          .map((target) => ({
            kind: 'webhook' as const,
            target: cloneTarget(target),
          }))
      : []),
    ...(otlpTargets.status === 'fulfilled'
      ? otlpTargets.value
          .filter((target) => shouldDeliverToTarget(target, input.event))
          .map((target) => ({
            kind: 'otlp-http' as const,
            target: cloneTarget(target),
          }))
      : []),
    ...(datadogTargets.status === 'fulfilled'
      ? datadogTargets.value
          .filter((target) => shouldDeliverToTarget(target, input.event))
          .map((target) => ({
            kind: 'datadog-http' as const,
            target: cloneTarget(target),
          }))
      : []),
    ...(newRelicTargets.status === 'fulfilled'
      ? newRelicTargets.value
          .filter((target) => shouldDeliverToTarget(target, input.event))
          .map((target) => ({
            kind: 'newrelic-http' as const,
            target: cloneTarget(target),
          }))
      : []),
    ...(grafanaTargets.status === 'fulfilled'
      ? grafanaTargets.value
          .filter((target) => shouldDeliverToTarget(target, input.event))
          .map((target) => ({
            kind: 'grafana-http' as const,
            target: cloneTarget(target),
          }))
      : []),
    ...(posthogTargets.status === 'fulfilled'
      ? posthogTargets.value
          .filter((target) => shouldDeliverToTarget(target, input.event))
          .map((target) => ({
            kind: 'posthog-http' as const,
            target: cloneTarget(target),
          }))
      : []),
  ]
}

async function deliverToTargets(
  targets: Array<RuntimeTarget>,
  event: ObservabilityTraceEvent,
  owner: Pick<DeliveryInput, 'userId' | 'workspaceId'>,
): Promise<void> {
  const workspaceId = owner.workspaceId
  if (!workspaceId) return
  await Promise.allSettled(
    targets.map((runtimeTarget) =>
      postTraceEventToTarget(runtimeTarget, event, {
        userId: owner.userId,
        workspaceId,
      }),
    ),
  )
}

function shouldDeliverToTarget(
  target: Pick<
    | ObservabilityWebhookTarget
    | ObservabilityOtlpHttpTarget
    | ObservabilityDatadogHttpTarget
    | ObservabilityNewRelicHttpTarget
    | ObservabilityGrafanaHttpTarget
    | ObservabilityPosthogHttpTarget,
    'apiKeyHashes' | 'samplingRatePpm'
  >,
  event: ObservabilityTraceEvent,
): boolean {
  // Per-destination api-key scoping: when set, only deliver events from those
  // keys. Without an api-key hash on the event we cannot prove membership, so
  // we skip (conservative).
  if (target.apiKeyHashes && target.apiKeyHashes.length > 0) {
    if (!event.apiKeyHash || !target.apiKeyHashes.includes(event.apiKeyHash)) {
      return false
    }
  }
  // Deterministic-but-cheap sampling so the configured rate is honored without
  // depending on global state. Full rate (1_000_000 ppm) always delivers.
  if (target.samplingRatePpm < 1_000_000) {
    if (sampleHash(event.generationId) >= target.samplingRatePpm) {
      return false
    }
  }
  return true
}

function sampleHash(value: string): number {
  let hash = 0
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) % 1_000_000
  }
  return hash
}

async function postTraceEventToTarget(
  runtimeTarget: RuntimeTarget,
  event: ObservabilityTraceEvent,
  owner: { userId: string; workspaceId: string },
): Promise<void> {
  const target = runtimeTarget.target
  const webhookBody =
    runtimeTarget.kind === 'webhook'
      ? JSON.stringify(buildWebhookPayload(runtimeTarget.target, event))
      : null
  let finalError: unknown
  let finalAttemptTimedOut = false
  let attemptCount = 0

  for (
    let attempt = 1;
    attempt <= OBSERVABILITY_DELIVERY_MAX_ATTEMPTS;
    attempt += 1
  ) {
    attemptCount = attempt
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS)
    try {
      if (runtimeTarget.kind === 'webhook') {
        const timestamp = Math.floor(Date.now() / 1_000)
        const signatureHeaders = runtimeTarget.target.signingSecret
          ? buildObservabilityWebhookSignatureHeaders(
              webhookBody!,
              runtimeTarget.target.signingSecret,
              timestamp,
            )
          : {}
        await postPublicWebhook({
          url: runtimeTarget.target.url,
          headers: buildDeliveryHeaders(
            runtimeTarget.target.headers,
            signatureHeaders,
          ),
          body: webhookBody!,
          signal: controller.signal,
        })
      } else if (runtimeTarget.kind === 'otlp-http') {
        await postOtlpUsageEvent(runtimeTarget.target, event, controller.signal)
      } else if (runtimeTarget.kind === 'datadog-http') {
        await postDatadogUsageEvent(
          runtimeTarget.target,
          event,
          controller.signal,
        )
      } else if (runtimeTarget.kind === 'newrelic-http') {
        await postNewRelicUsageEvent(
          runtimeTarget.target,
          event,
          controller.signal,
        )
      } else if (runtimeTarget.kind === 'grafana-http') {
        await postGrafanaUsageEvent(runtimeTarget.target, event, controller.signal)
      } else {
        await postPosthogUsageEvent(runtimeTarget.target, event, controller.signal)
      }
      finalError = undefined
      finalAttemptTimedOut = false
      break
    } catch (error) {
      finalError = error
      finalAttemptTimedOut = controller.signal.aborted
      const delayMs = observabilityRetryDelayMs(attempt)
      if (delayMs === null || !isRetryableObservabilityDeliveryError(error))
        break
      await wait(delayMs)
    } finally {
      clearTimeout(timer)
    }
  }

  if (finalError === undefined) {
    const outcome = {
      destinationId: target.id,
      status: 'delivered',
      userId: owner.userId,
      workspaceId: owner.workspaceId,
    } as const
    await recordDeliveryHealth(outcome)
    await recordDeliveryHistory({ ...outcome, attemptCount })
  } else {
    // Swallow all delivery errors. A misbehaving sink must never surface to the
    // caller or affect the model response. Do not log the URL or headers (they
    // may carry secrets).
    console.warn(
      runtimeTarget.kind === 'webhook'
        ? 'Observability webhook delivery failed (non-fatal).'
        : runtimeTarget.kind === 'otlp-http'
          ? 'Observability OTLP delivery failed (non-fatal).'
          : runtimeTarget.kind === 'datadog-http'
            ? 'Observability Datadog delivery failed (non-fatal).'
            : runtimeTarget.kind === 'newrelic-http'
              ? 'Observability New Relic delivery failed (non-fatal).'
              : runtimeTarget.kind === 'grafana-http'
                ? 'Observability Grafana delivery failed (non-fatal).'
                : 'Observability PostHog delivery failed (non-fatal).',
    )
    const outcome = {
      destinationId: target.id,
      errorCode: classifyDeliveryError(finalError, finalAttemptTimedOut),
      status: 'failed',
      userId: owner.userId,
      workspaceId: owner.workspaceId,
    } as const
    await recordDeliveryHealth(outcome)
    await recordDeliveryHistory({ ...outcome, attemptCount })
  }
}

const reservedDeliveryHeaders = new Set([
  'content-type',
  'user-agent',
  'x-ai-gateway-signature',
  'x-ai-gateway-timestamp',
])

function buildDeliveryHeaders(
  customHeaders: Record<string, string>,
  signatureHeaders: Record<string, string>,
): Record<string, string> {
  const headers = Object.fromEntries(
    Object.entries(customHeaders).filter(
      ([name]) => !reservedDeliveryHeaders.has(name.toLowerCase()),
    ),
  )
  return {
    ...headers,
    'content-type': 'application/json',
    'user-agent': 'ai-gateway-observability/1',
    ...signatureHeaders,
  }
}

function wait(delayMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs))
}

type DeliveryHealthInput = ObservabilityDestinationDeliveryInput

async function recordDeliveryHealth(input: DeliveryHealthInput): Promise<void> {
  try {
    await recordObservabilityDestinationDelivery(input)
  } catch {
    // Health persistence is diagnostic only and must remain fail-open. Keep
    // the warning fixed so destination config and delivery content cannot leak.
    console.warn('Observability delivery health update failed (non-fatal).')
  }
}

async function recordDeliveryHistory(
  input: DeliveryHealthInput & { attemptCount: number },
): Promise<void> {
  try {
    await recordObservabilityDeliveryHistory(input)
  } catch {
    // History is diagnostic only. Never leak delivery configuration or event
    // content through either the warning or the caller's response path.
    console.warn(
      'Observability delivery history persistence failed (non-fatal).',
    )
  }
}

function classifyDeliveryError(
  error: unknown,
  timedOut: boolean,
): DeliveryHealthInput['errorCode'] {
  if (
    timedOut ||
    isNamedError(error, 'AbortError') ||
    isNamedError(error, 'TimeoutError')
  ) {
    return 'timeout'
  }
  const code = errorCode(error)
  if (code === 'request_aborted') return 'timeout'
  if (code === 'transport_failed' || code === 'dns_lookup_failed')
    return 'network'
  if (
    code === 'http_rejected' ||
    code === 'url_rejected' ||
    code === 'ssrf_rejected' ||
    code === 'dns_rejected' ||
    (error instanceof Error &&
      /did not accept|requires a public|public addresses/i.test(error.message))
  ) {
    return 'rejected'
  }
  if (
    error instanceof TypeError ||
    (error instanceof Error &&
      typeof (error as Error & { code?: unknown }).code === 'string')
  ) {
    return 'network'
  }
  return 'unknown'
}

function errorCode(error: unknown): string | null {
  return typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
    ? error.code
    : null
}

function isNamedError(error: unknown, name: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === name
  )
}

export function buildWebhookPayload(
  target: ObservabilityWebhookTarget,
  event: ObservabilityTraceEvent,
): Record<string, unknown> {
  return {
    type: 'gateway.usage',
    destination_id: target.id,
    generation_id: event.generationId,
    // Privacy mode strips the api-key fingerprint; metadata-only either way.
    api_key_hash: target.privacyMode ? null : (event.apiKeyHash ?? null),
    api_key_name: target.privacyMode ? null : (event.apiKeyName ?? null),
    model: event.model,
    provider: event.provider,
    status_code: event.statusCode,
    streamed: event.streamed,
    latency_ms: event.latencyMs,
    cost_micro_usd: event.costMicroUsd,
    usage: {
      prompt_tokens: event.promptTokens ?? null,
      completion_tokens: event.completionTokens ?? null,
      total_tokens: event.totalTokens ?? null,
    },
  }
}
