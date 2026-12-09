import { describe, expect, it, vi } from 'vitest'

import {
  buildOtlpLogsPayload,
  postOtlpUsageEvent,
} from './observability-otlp-http.server'

const target = {
  apiKeyHashes: null,
  endpoint: 'https://8.8.8.8/v1/logs',
  headers: { authorization: 'Bearer collector-token' },
  id: 'destination-1',
  name: 'OTLP collector',
  privacyMode: false,
  samplingRatePpm: 1_000_000,
}

const event = {
  apiKeyHash: 'key-hash',
  apiKeyName: 'production-key',
  completionTokens: 13,
  costMicroUsd: 99,
  generationId: 'generation-1',
  latencyMs: 42,
  model: 'provider/model',
  promptTokens: 7,
  provider: 'provider',
  statusCode: 200,
  streamed: true,
  totalTokens: 20,
}

describe('OTLP/HTTP logs delivery', () => {
  it('builds one valid metadata-only OTLP JSON log record', () => {
    const payload = buildOtlpLogsPayload(
      target,
      event,
      new Date('2026-09-25T00:00:00.123Z'),
    )

    expect(payload.resourceLogs).toHaveLength(1)
    const record = payload.resourceLogs[0]?.scopeLogs[0]?.logRecords[0]
    expect(record).toMatchObject({
      body: { stringValue: 'gateway.usage' },
      observedTimeUnixNano: '1790294400123000000',
      severityNumber: 9,
      severityText: 'INFO',
      timeUnixNano: '1790294400123000000',
    })
    expect(record?.attributes).toEqual(
      expect.arrayContaining([
        { key: 'destination_id', value: { stringValue: 'destination-1' } },
        { key: 'generation_id', value: { stringValue: 'generation-1' } },
        { key: 'model', value: { stringValue: 'provider/model' } },
        { key: 'provider', value: { stringValue: 'provider' } },
        { key: 'status_code', value: { intValue: '200' } },
        { key: 'streamed', value: { boolValue: true } },
        { key: 'latency_ms', value: { intValue: '42' } },
        { key: 'cost_micro_usd', value: { intValue: '99' } },
        { key: 'prompt_tokens', value: { intValue: '7' } },
        { key: 'completion_tokens', value: { intValue: '13' } },
        { key: 'total_tokens', value: { intValue: '20' } },
        { key: 'privacy_mode', value: { boolValue: false } },
        { key: 'api_key_hash', value: { stringValue: 'key-hash' } },
        { key: 'api_key_name', value: { stringValue: 'production-key' } },
      ]),
    )
  })

  it('omits API-key metadata in privacy mode and never serializes content', () => {
    const sensitiveEvent = {
      ...event,
      content: 'secret completion',
      messages: [{ content: 'secret prompt' }],
      prompt: 'secret prompt',
      response: 'secret response',
    }
    const serialized = JSON.stringify(
      buildOtlpLogsPayload({ ...target, privacyMode: true }, sensitiveEvent),
    )

    expect(serialized).not.toContain('key-hash')
    expect(serialized).not.toContain('production-key')
    expect(serialized).not.toContain('secret')
    expect(serialized).not.toContain('messages')
    const attributes = buildOtlpLogsPayload(
      { ...target, privacyMode: true },
      sensitiveEvent,
    ).resourceLogs[0]?.scopeLogs[0]?.logRecords[0]?.attributes
    expect(attributes?.map(({ key }) => key)).not.toContain('prompt')
    expect(attributes?.map(({ key }) => key)).not.toContain('response')
  })

  it('omits unavailable optional attributes instead of inventing values', () => {
    const payload = buildOtlpLogsPayload(target, {
      ...event,
      apiKeyHash: null,
      apiKeyName: undefined,
      completionTokens: undefined,
      promptTokens: undefined,
      totalTokens: undefined,
    })
    const keys = payload.resourceLogs[0]?.scopeLogs[0]?.logRecords[0]?.attributes.map(
      ({ key }) => key,
    )

    expect(keys).not.toContain('api_key_hash')
    expect(keys).not.toContain('api_key_name')
    expect(keys).not.toContain('prompt_tokens')
    expect(keys).not.toContain('completion_tokens')
    expect(keys).not.toContain('total_tokens')
  })

  it('forces OTLP headers and uses the hardened public webhook transport', async () => {
    const post = vi.fn().mockResolvedValue(200)
    const controller = new AbortController()

    await postOtlpUsageEvent(
      {
        ...target,
        headers: {
          authorization: 'Bearer collector-token',
          'Content-Type': 'text/plain',
          'USER-AGENT': 'untrusted-agent',
        },
      },
      event,
      controller.signal,
      { lookupAddresses: vi.fn(), post },
    )

    expect(post).toHaveBeenCalledOnce()
    const [url, address, headers, body, signal] = post.mock.calls[0]!
    expect(url.href).toBe('https://8.8.8.8/v1/logs')
    expect(address).toEqual({ address: '8.8.8.8', family: 4 })
    expect(headers).toEqual({
      authorization: 'Bearer collector-token',
      'content-type': 'application/json',
      'user-agent': 'ai-gateway-observability-otlp/1',
    })
    expect(JSON.parse(body)).toMatchObject({ resourceLogs: expect.any(Array) })
    expect(signal).toBe(controller.signal)
  })

  it('rethrows transport errors without logging', async () => {
    const error = new Error('collector failed')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(
      postOtlpUsageEvent(target, event, new AbortController().signal, {
        lookupAddresses: vi.fn(),
        post: vi.fn().mockRejectedValue(error),
      }),
    ).rejects.toMatchObject({ code: 'transport_failed' })
    expect(warn).not.toHaveBeenCalled()
    expect(errorLog).not.toHaveBeenCalled()
  })

  it('rejects an invalid observed time', () => {
    expect(() => buildOtlpLogsPayload(target, event, new Date('invalid'))).toThrow(
      'Observed time must be a valid date.',
    )
  })
})
