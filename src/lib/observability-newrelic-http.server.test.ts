import { describe, expect, it, vi } from 'vitest'

import {
  buildNewRelicLogsPayload,
  isValidNewRelicHttpConfig,
  postNewRelicUsageEvent,
} from './observability-newrelic-http.server'

const config = {
  api_key: 'NRAK-0123456789abcdef0123456789abcdef',
  endpoint: 'https://log-api.newrelic.com/log/v1',
}

const target = {
  apiKeyHashes: null,
  endpoint: config.endpoint,
  headers: { 'Api-Key': config.api_key, authorization: 'must-not-forward' },
  id: 'destination-1',
  name: 'New Relic',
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

describe('New Relic HTTP log delivery', () => {
  it('builds a metadata-only New Relic usage envelope', () => {
    expect(
      buildNewRelicLogsPayload(
        target,
        event,
        new Date('2026-09-25T00:00:00.123Z'),
      ),
    ).toEqual([
      {
        message: 'gateway.usage',
        timestamp: 1_790_294_400_123,
        attributes: {
          api_key_hash: 'key-hash',
          api_key_name: 'production-key',
          completion_tokens: 13,
          cost_micro_usd: 99,
          destination_id: 'destination-1',
          generation_id: 'generation-1',
          latency_ms: 42,
          model: 'provider/model',
          prompt_tokens: 7,
          provider: 'provider',
          service: 'ai-gateway',
          status_code: 200,
          streamed: true,
          total_tokens: 20,
        },
      },
    ])
  })

  it('removes API key identity in privacy mode and ignores sensitive extras', () => {
    const serialized = JSON.stringify(
      buildNewRelicLogsPayload(
        { ...target, privacyMode: true },
        {
          ...event,
          headers: { authorization: 'secret authorization' },
          payload: 'secret payload',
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
    expect(serialized).not.toContain('api_key_hash')
    expect(serialized).not.toContain('api_key_name')
    expect(serialized).not.toContain('secret')
    expect(serialized).not.toContain('authorization')
    expect(serialized).not.toContain('payload')
    expect(serialized).not.toContain('rawError')
    expect(serialized).not.toContain(config.endpoint)
    expect(serialized).not.toContain(config.api_key)
  })

  it.each([
    ['US', 'https://log-api.newrelic.com/log/v1'],
    ['US explicit port', 'https://log-api.newrelic.com:443/log/v1'],
    ['EU', 'https://log-api.eu.newrelic.com/log/v1'],
    ['EU explicit port', 'https://log-api.eu.newrelic.com:443/log/v1'],
  ])('accepts the %s New Relic endpoint', (_name, endpoint) => {
    expect(isValidNewRelicHttpConfig({ ...config, endpoint })).toBe(true)
  })

  it.each([
    ['non-HTTPS', { ...config, endpoint: 'http://log-api.newrelic.com/log/v1' }],
    ['non-443 port', { ...config, endpoint: 'https://log-api.newrelic.com:8443/log/v1' }],
    ['credentials', { ...config, endpoint: 'https://user:pass@log-api.newrelic.com/log/v1' }],
    ['query', { ...config, endpoint: `${config.endpoint}?source=unsafe` }],
    ['fragment', { ...config, endpoint: `${config.endpoint}#unsafe` }],
    ['wrong path', { ...config, endpoint: 'https://log-api.newrelic.com/log/v1/' }],
    ['private host', { ...config, endpoint: 'https://127.0.0.1/log/v1' }],
    ['lookalike host', { ...config, endpoint: 'https://log-api.newrelic.com.evil.example/log/v1' }],
    ['redirect option', { ...config, follow_redirects: true }],
    ['placeholder key', { ...config, api_key: 'replace-with-real-key' }],
    ['control character', { ...config, api_key: `${config.api_key}\r\nunsafe` }],
    ['trailing control character', { ...config, api_key: `${config.api_key}\n` }],
    ['short key', { ...config, api_key: 'too-short' }],
  ])('rejects %s configuration', (_name, candidate) => {
    expect(isValidNewRelicHttpConfig(candidate)).toBe(false)
  })

  it('uses fixed headers and the SSRF-safe injected transport', async () => {
    const post = vi.fn().mockResolvedValue(202)
    const signal = new AbortController().signal

    await postNewRelicUsageEvent(target, event, signal, {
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
      'Api-Key': config.api_key,
      'content-type': 'application/json',
      'user-agent': 'ai-gateway-observability-newrelic/1',
    })
    expect(body).not.toContain(config.endpoint)
    expect(body).not.toContain(config.api_key)
    expect(body).not.toContain('must-not-forward')
    expect(postedSignal).toBe(signal)
  })

  it('rejects private DNS answers before any network post', async () => {
    const post = vi.fn()

    await expect(
      postNewRelicUsageEvent(target, event, new AbortController().signal, {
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
      postNewRelicUsageEvent(target, event, new AbortController().signal, {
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

  it('returns a fixed validation error without echoing endpoint or API key', async () => {
    await expect(
      postNewRelicUsageEvent(
        { ...target, endpoint: 'https://localhost/log/v1?secret=value' },
        event,
        new AbortController().signal,
        { lookupAddresses: vi.fn(), post: vi.fn() },
      ),
    ).rejects.toMatchObject({
      code: 'config_rejected',
      message: 'New Relic HTTP configuration was rejected.',
    })
  })

  it('rejects invalid timestamps', () => {
    expect(() =>
      buildNewRelicLogsPayload(target, event, new Date('invalid')),
    ).toThrow('Observed time must be a valid date.')
  })
})
