import { describe, expect, it, vi } from 'vitest'

import {
  buildDatadogLogsPayload,
  isValidDatadogHttpConfig,
  postDatadogUsageEvent,
} from './observability-datadog-http.server'

const config = {
  api_key: '0123456789abcdef0123456789abcdef',
  endpoint: 'https://http-intake.logs.datadoghq.com/api/v2/logs',
}

const target = {
  apiKeyHashes: null,
  endpoint: config.endpoint,
  headers: {'DD-API-KEY': config.api_key},
  id: 'destination-1',
  name: 'Datadog',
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

describe('Datadog HTTP log delivery', () => {
  it('builds a metadata-only Datadog usage envelope', () => {
    const payload = buildDatadogLogsPayload(
      target,
      event,
      new Date('2026-09-25T00:00:00.123Z'),
    )

    expect(payload).toEqual([
      {
        ai_gateway: {
          api_key_hash: 'key-hash',
          api_key_name: 'production-key',
          cost_micro_usd: 99,
          destination_id: 'destination-1',
          generation_id: 'generation-1',
          latency_ms: 42,
          model: 'provider/model',
          provider: 'provider',
          status_code: 200,
          streamed: true,
          usage: {
            completion_tokens: 13,
            prompt_tokens: 7,
            total_tokens: 20,
          },
        },
        ddsource: 'ai-gateway',
        message: 'gateway.usage',
        service: 'ai-gateway',
        status: 'info',
        timestamp: 1_790_294_400_123,
      },
    ])
  })

  it('omits key identity in privacy mode and never serializes sensitive extras', () => {
    const serialized = JSON.stringify(
      buildDatadogLogsPayload(
        { ...target, privacyMode: true },
        {
          ...event,
          prompt: 'secret prompt',
          rawError: 'secret raw error',
          response: 'secret response',
          secret: 'secret credential',
          url: 'https://secret.example/path',
        } as typeof event,
      ),
    )

    expect(serialized).not.toContain('key-hash')
    expect(serialized).not.toContain('production-key')
    expect(serialized).not.toContain('secret')
    expect(serialized).not.toContain('url')
    expect(serialized).not.toContain('rawError')
    expect(serialized).not.toContain(config.endpoint)
    expect(serialized).not.toContain(config.api_key)
  })

  it.each([
    ['non-HTTPS', { ...config, endpoint: 'http://http-intake.logs.datadoghq.com/api/v2/logs' }],
    ['non-443 port', { ...config, endpoint: 'https://http-intake.logs.datadoghq.com:8443/api/v2/logs' }],
    ['credentials', { ...config, endpoint: 'https://user:pass@http-intake.logs.datadoghq.com/api/v2/logs' }],
    ['query', { ...config, endpoint: `${config.endpoint}?ddsource=unsafe` }],
    ['fragment', { ...config, endpoint: `${config.endpoint}#unsafe` }],
    ['wrong path', { ...config, endpoint: 'https://http-intake.logs.datadoghq.com/api/v1/input' }],
    ['private host', { ...config, endpoint: 'https://127.0.0.1/api/v2/logs' }],
    ['lookalike host', { ...config, endpoint: 'https://http-intake.logs.datadoghq.com.evil.example/api/v2/logs' }],
    ['custom headers', { ...config, headers: { authorization: 'secret' } }],
    ['redirect option', { ...config, follow_redirects: true }],
    ['placeholder API key', { ...config, api_key: 'example-api-key-example-api-key-12' }],
    ['header-unsafe API key', { ...config, api_key: `${config.api_key}\r\nunsafe` }],
  ])('rejects %s configuration', (_name, candidate) => {
    expect(isValidDatadogHttpConfig(candidate)).toBe(false)
  })

  it('accepts supported Datadog sites on effective port 443', () => {
    for (const endpoint of [
      'https://http-intake.logs.datadoghq.com:443/api/v2/logs',
      'https://http-intake.logs.datadoghq.eu/api/v2/logs',
      'https://http-intake.logs.us3.datadoghq.com/api/v2/logs',
      'https://http-intake.logs.us5.datadoghq.com/api/v2/logs',
      'https://http-intake.logs.ap1.datadoghq.com/api/v2/logs',
      'https://http-intake.logs.ap2.datadoghq.com/api/v2/logs',
      'https://http-intake.logs.ddog-gov.com/api/v2/logs',
    ]) {
      expect(isValidDatadogHttpConfig({ ...config, endpoint })).toBe(true)
    }
  })

  it('uses fixed headers and the SSRF-safe pinned-address transport', async () => {
    const post = vi.fn().mockResolvedValue(202)
    const signal = new AbortController().signal

    await postDatadogUsageEvent(target, event, signal, {
      lookupAddresses: vi
        .fn()
        .mockResolvedValue([{ address: '8.8.8.8', family: 4 }]),
      post,
    })

    expect(post).toHaveBeenCalledOnce()
    const [url, address, headers, body, postedSignal] = post.mock.calls[0]!
    expect(url.href).toBe(config.endpoint)
    expect(address).toEqual({ address: '8.8.8.8', family: 4 })
    expect(headers).toEqual({
      'content-type': 'application/json',
      'dd-api-key': config.api_key,
      'user-agent': 'ai-gateway-observability-datadog/1',
    })
    expect(JSON.parse(body)).toEqual(expect.any(Array))
    expect(body).not.toContain(config.endpoint)
    expect(body).not.toContain(config.api_key)
    expect(postedSignal).toBe(signal)
  })

  it('rejects private DNS answers before any network post', async () => {
    const post = vi.fn()

    await expect(
      postDatadogUsageEvent(target, event, new AbortController().signal, {
        lookupAddresses: vi
          .fn()
          .mockResolvedValue([{ address: '10.0.0.1', family: 4 }]),
        post,
      }),
    ).rejects.toMatchObject({ code: 'dns_rejected' })
    expect(post).not.toHaveBeenCalled()
  })

  it('rejects redirects without following or exposing configuration', async () => {
    const post = vi.fn().mockResolvedValue(302)

    await expect(
      postDatadogUsageEvent(target, event, new AbortController().signal, {
        lookupAddresses: vi
          .fn()
          .mockResolvedValue([{ address: '8.8.8.8', family: 4 }]),
        post,
      }),
    ).rejects.toMatchObject({
      code: 'http_rejected',
      message: 'Webhook endpoint rejected the event.',
      status: 302,
    })
    expect(post).toHaveBeenCalledOnce()
  })

  it('returns a fixed validation error without echoing URL or API key', async () => {
    const unsafe = {
      ...target,
      endpoint: 'https://localhost/api/v2/logs?secret=value',
    }

    await expect(
      postDatadogUsageEvent(
        unsafe,
        event,
        new AbortController().signal,
        { lookupAddresses: vi.fn(), post: vi.fn() },
      ),
    ).rejects.toMatchObject({
      code: 'config_rejected',
      message: 'Datadog HTTP configuration was rejected.',
    })
  })

  it('rejects invalid timestamps', () => {
    expect(() =>
      buildDatadogLogsPayload(target, event, new Date('invalid')),
    ).toThrow('Observed time must be a valid date.')
  })
})
