import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bindBackgroundTasks, runWithBackgroundTasks, scheduleBackgroundTask } from './background-tasks.server'
import { scheduleObservabilityTraceEvent } from './observability-delivery.server'

const boundary = vi.hoisted(() => ({
  list: vi.fn(), listOtlp: vi.fn(), listDatadog: vi.fn(), listNewRelic: vi.fn(), listGrafana: vi.fn(), listPosthog: vi.fn(),
  post: vi.fn(), record: vi.fn(), history: vi.fn(),
  unexpectedAdapter: vi.fn(() => { throw new Error('Unexpected adapter in webhook-only suite') }),
}))
vi.mock('#/lib/observability-destinations.server', () => ({
  listEnabledWebhookDestinationsForRuntime: boundary.list,
  listEnabledOtlpHttpDestinationsForRuntime: boundary.listOtlp,
  listEnabledDatadogHttpDestinationsForRuntime: boundary.listDatadog,
  listEnabledNewRelicHttpDestinationsForRuntime: boundary.listNewRelic,
  listEnabledGrafanaHttpDestinationsForRuntime: boundary.listGrafana,
  listEnabledPosthogHttpDestinationsForRuntime: boundary.listPosthog,
  recordObservabilityDestinationDelivery: boundary.record,
}))
vi.mock('#/lib/observability-webhook-egress.server', () => ({ postPublicWebhook: boundary.post }))
vi.mock('#/lib/observability-otlp-http.server', () => ({ postOtlpUsageEvent: boundary.unexpectedAdapter }))
vi.mock('#/lib/observability-datadog-http.server', () => ({ postDatadogUsageEvent: boundary.unexpectedAdapter }))
vi.mock('#/lib/observability-newrelic-http.server', () => ({ postNewRelicUsageEvent: boundary.unexpectedAdapter }))
vi.mock('#/lib/observability-grafana-http.server', () => ({ postGrafanaUsageEvent: boundary.unexpectedAdapter }))
vi.mock('#/lib/observability-posthog-http.server', () => ({ postPosthogUsageEvent: boundary.unexpectedAdapter }))
vi.mock('#/lib/observability-delivery-history.server', () => ({ recordObservabilityDeliveryHistory: boundary.history }))
beforeEach(() => {
  vi.clearAllMocks()
  boundary.listOtlp.mockResolvedValue([])
  boundary.listDatadog.mockResolvedValue([])
  boundary.listNewRelic.mockResolvedValue([])
  boundary.listGrafana.mockResolvedValue([])
  boundary.listPosthog.mockResolvedValue([])
  boundary.record.mockResolvedValue(undefined)
  boundary.history.mockResolvedValue(true)
})
afterEach(() => {
  expect(boundary.unexpectedAdapter).not.toHaveBeenCalled()
  vi.restoreAllMocks()
})

describe('background observability delivery', () => {
  it('returns while webhook is pending and registers its lifetime with the Worker', async () => {
    let finish!: () => void
    boundary.post.mockReturnValue(new Promise<void>(resolve => { finish = resolve }))
    boundary.list.mockResolvedValue([{ id: 'destination', name: null, url: 'https://hooks.example.com', headers: {}, apiKeyHashes: null, samplingRatePpm: 1_000_000, privacyMode: true }])
    const waitUntil = vi.fn()
    const result = await runWithBackgroundTasks({ waitUntil }, () => scheduleObservabilityTraceEvent({ userId: 'user', workspaceId: 'workspace', event: { generationId: 'generation', latencyMs: 1, costMicroUsd: 1, model: 'model', provider: 'provider', statusCode: 200, streamed: true } }))
    expect(result.attempted).toBe(1)
    expect(waitUntil).toHaveBeenCalledTimes(1)
    expect(boundary.list).toHaveBeenCalledTimes(1)
    finish()
    await waitUntil.mock.calls[0][0]
    expect(boundary.list).toHaveBeenCalledTimes(1)
    expect(boundary.record).toHaveBeenCalledWith({
      destinationId: 'destination',
      status: 'delivered',
      userId: 'user',
      workspaceId: 'workspace',
    })
    expect(boundary.history).toHaveBeenCalledExactlyOnceWith({
      destinationId: 'destination', status: 'delivered', userId: 'user',
      workspaceId: 'workspace', attemptCount: 1,
    })
  })
  it.each([301, 302, 303, 307, 308])('records redirect %i once without private metadata or retry', async status => {
    const privateValue = 'private-redirect-marker'
    boundary.list.mockResolvedValue([{
      id: 'destination', name: privateValue,
      url: `https://hooks.example.com/${privateValue}`,
      headers: { authorization: privateValue }, apiKeyHashes: null,
      samplingRatePpm: 1_000_000, privacyMode: true,
    }])
    boundary.post.mockRejectedValue(Object.assign(new Error(privateValue), {
      code: 'http_rejected', status,
      location: `http://127.0.0.1/${privateValue}`,
    }))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const waitUntil = vi.fn()
    const result = await runWithBackgroundTasks({ waitUntil }, () => scheduleObservabilityTraceEvent({
      userId: 'user', workspaceId: 'workspace',
      event: { generationId: privateValue, model: privateValue, provider: privateValue,
        latencyMs: 1, costMicroUsd: 1, statusCode: 200, streamed: true },
    }))
    expect(result).toEqual({ attempted: 1 })
    expect(waitUntil).toHaveBeenCalledTimes(1)
    await expect(waitUntil.mock.calls[0][0]).resolves.toBeUndefined()
    expect(boundary.post).toHaveBeenCalledTimes(1)
    const outcome = {
      destinationId: 'destination', errorCode: 'rejected', status: 'failed',
      userId: 'user', workspaceId: 'workspace',
    }
    expect(boundary.record).toHaveBeenCalledExactlyOnceWith(outcome)
    expect(boundary.history).toHaveBeenCalledExactlyOnceWith({ ...outcome, attemptCount: 1 })
    expect(warn).toHaveBeenCalledExactlyOnceWith('Observability webhook delivery failed (non-fatal).')
    expect(JSON.stringify([result, boundary.record.mock.calls, boundary.history.mock.calls, warn.mock.calls]))
      .not.toContain(privateValue)
  })
  it('rebinds the originating Worker context when a stream callback runs elsewhere', async () => {
    const first = vi.fn()
    const other = vi.fn()
    const callback = runWithBackgroundTasks({ waitUntil: first }, () => bindBackgroundTasks(() => scheduleBackgroundTask(Promise.resolve())))
    runWithBackgroundTasks({ waitUntil: other }, callback)
    expect(first).toHaveBeenCalledTimes(1)
    expect(other).not.toHaveBeenCalled()
    await first.mock.calls[0][0]
  })
  it('contains failures without leaking the destination or token', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const waitUntil = vi.fn()
    runWithBackgroundTasks({ waitUntil }, () => scheduleBackgroundTask(Promise.reject(new Error('secret fixture'))))
    await expect(waitUntil.mock.calls[0][0]).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledWith('Background task failed (non-fatal).')
  })
})
