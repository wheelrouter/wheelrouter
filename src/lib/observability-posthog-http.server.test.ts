import { describe, expect, it, vi } from 'vitest'

import {
  buildPosthogBatchPayload,
  isValidPosthogHttpConfig,
  postPosthogUsageEvent,
} from './observability-posthog-http.server'

const config = {
  endpoint: 'https://us.i.posthog.com/batch/',
  projectKey: 'phc_0123456789abcdef0123456789abcdef',
}

const target = {
  apiKeyHashes: null,
  endpoint: config.endpoint,
  id: 'destination-1',
  name: 'PostHog',
  privacyMode: false,
  projectKey: config.projectKey,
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

describe('PostHog Cloud batch delivery', () => {
  it('builds a deterministic metadata-only batch envelope', () => {
    expect(
      buildPosthogBatchPayload(
        target,
        event,
        new Date('2026-09-25T00:00:00.123Z'),
      ),
    ).toEqual({
      api_key: config.projectKey,
      batch: [
        {
          event: 'gateway.usage',
          properties: {
            api_key_hash: 'key-hash',
            api_key_name: 'production-key',
            completion_tokens: 13,
            cost_micro_usd: 99,
            destination_id: 'destination-1',
            distinct_id: 'destination:destination-1',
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
          timestamp: '2026-09-25T00:00:00.123Z',
        },
      ],
    })
  })

  it('removes key identity in privacy mode and ignores sensitive extras', () => {
    const serialized = JSON.stringify(
      buildPosthogBatchPayload(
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
    expect(serialized).not.toContain('authorization')
    expect(serialized).not.toContain('payload')
    expect(serialized).not.toContain('rawError')
    expect(serialized).not.toContain(config.endpoint)
  })

  it.each([
    ['US', 'https://us.i.posthog.com/batch/'],
    ['US explicit port', 'https://us.i.posthog.com:443/batch/'],
    ['EU', 'https://eu.i.posthog.com/batch/'],
    ['EU explicit port', 'https://eu.i.posthog.com:443/batch/'],
  ])('accepts the %s PostHog Cloud endpoint', (_name, endpoint) => {
    expect(isValidPosthogHttpConfig({ ...config, endpoint })).toBe(true)
  })

  it.each([
    ['non-HTTPS', { ...config, endpoint: 'http://us.i.posthog.com/batch/' }],
    ['non-443 port', { ...config, endpoint: 'https://us.i.posthog.com:8443/batch/' }],
    ['credentials', { ...config, endpoint: 'https://user:pass@us.i.posthog.com/batch/' }],
    ['query', { ...config, endpoint: `${config.endpoint}?source=unsafe` }],
    ['fragment', { ...config, endpoint: `${config.endpoint}#unsafe` }],
    ['wrong path', { ...config, endpoint: 'https://us.i.posthog.com/batch' }],
    ['private host', { ...config, endpoint: 'https://127.0.0.1/batch/' }],
    ['lookalike host', { ...config, endpoint: 'https://us.i.posthog.com.evil.example/batch/' }],
    ['unknown field', { ...config, headers: { authorization: 'secret' } }],
    ['placeholder key', { ...config, projectKey: 'phc_replace-with-real-project-key' }],
    ['missing prefix', { ...config, projectKey: '0123456789abcdef0123456789abcdef' }],
    ['control character', { ...config, projectKey: `${config.projectKey}\n` }],
    ['space', { ...config, projectKey: `${config.projectKey} unsafe` }],
    ['short key', { ...config, projectKey: 'phc_too-short' }],
    ['punctuation key', { ...config, projectKey: 'phc_0123456789abc!defgh' }],
    ['long key', { ...config, projectKey: `phc_${'a'.repeat(253)}` }],
  ])('rejects %s configuration', (_name, candidate) => {
    expect(isValidPosthogHttpConfig(candidate)).toBe(false)
  })

  it('rejects accessor and non-plain configuration without invoking it', () => {
    const getter = vi.fn(() => config.projectKey)
    const accessor = Object.defineProperty(
      { endpoint: config.endpoint },
      'projectKey',
      { enumerable: true, get: getter },
    )
    expect(isValidPosthogHttpConfig(accessor)).toBe(false)
    expect(getter).not.toHaveBeenCalled()
    expect(
      isValidPosthogHttpConfig(
        Object.assign(Object.create({ inherited: true }), config),
      ),
    ).toBe(false)
  })

  it('uses fixed headers and the SSRF-safe injected transport', async () => {
    const post = vi.fn().mockResolvedValue(200)
    const signal = new AbortController().signal

    await postPosthogUsageEvent(target, event, signal, {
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
      'user-agent': 'ai-gateway-observability-posthog/1',
    })
    expect(JSON.parse(body)).toEqual(expect.objectContaining({ api_key: config.projectKey }))
    expect(body).not.toContain(config.endpoint)
    expect(postedSignal).toBe(signal)
  })

  it('rejects private DNS answers before any network post', async () => {
    const post = vi.fn()
    await expect(
      postPosthogUsageEvent(target, event, new AbortController().signal, {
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
      postPosthogUsageEvent(target, event, new AbortController().signal, {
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
  })

  it('returns a fixed validation error without echoing endpoint or key', async () => {
    await expect(
      postPosthogUsageEvent(
        { ...target, projectKey: 'phc_replace-with-real-project-key' },
        event,
        new AbortController().signal,
        { lookupAddresses: vi.fn(), post: vi.fn() },
      ),
    ).rejects.toMatchObject({
      code: 'config_rejected',
      message: 'PostHog HTTP configuration was rejected.',
    })
  })

  it('rejects invalid timestamps', () => {
    expect(() =>
      buildPosthogBatchPayload(target, event, new Date('invalid')),
    ).toThrow('Observed time must be a valid date.')
  })
})
