import { describe, expect, it, vi } from 'vitest'

import {
  buildGrafanaLogsPayload,
  isValidGrafanaHttpConfig,
  postGrafanaUsageEvent,
} from './observability-grafana-http.server'

const authorization = 'Basic MTIzNDU2OmdsY19zZWNyZXQ='
const endpoint =
  'https://otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/logs'
const config = { authorization, endpoint }
const target = {
  apiKeyHashes: ['key-hash'],
  endpoint,
  headers: { Authorization: authorization, 'x-untrusted': 'must-not-forward' },
  id: 'destination-1',
  name: 'Grafana Cloud',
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

describe('Grafana Cloud OTLP/HTTP logs delivery', () => {
  it('reuses the metadata-only OTLP JSON envelope', () => {
    const payload = buildGrafanaLogsPayload(
      target,
      event,
      new Date('2026-09-25T00:00:00.123Z'),
    )
    const record = payload.resourceLogs[0]?.scopeLogs[0]?.logRecords[0]

    expect(record).toMatchObject({
      body: { stringValue: 'gateway.usage' },
      timeUnixNano: '1790294400123000000',
    })
    expect(record?.attributes).toEqual(
      expect.arrayContaining([
        { key: 'destination_id', value: { stringValue: 'destination-1' } },
        { key: 'api_key_hash', value: { stringValue: 'key-hash' } },
        { key: 'api_key_name', value: { stringValue: 'production-key' } },
      ]),
    )
  })

  it('omits key identity and sensitive extras in privacy mode', () => {
    const serialized = JSON.stringify(
      buildGrafanaLogsPayload(
        { ...target, privacyMode: true },
        {
          ...event,
          headers: { authorization: 'secret authorization' },
          payload: 'secret payload',
          prompt: 'secret prompt',
          rawError: 'secret raw error',
          response: 'secret response',
          url: 'https://secret.example/path',
        } as typeof event,
      ),
    )

    expect(serialized).not.toContain('key-hash')
    expect(serialized).not.toContain('production-key')
    expect(serialized).not.toContain('secret')
    expect(serialized).not.toContain(authorization)
    expect(serialized).not.toContain(endpoint)
  })

  it.each([
    endpoint,
    'https://otlp-gateway-prod-eu-west-2.grafana.net:443/otlp/v1/logs',
    'https://otlp-gateway-prod-123.grafana.net/otlp/v1/logs',
  ])('accepts the official regional endpoint %s', (candidate) => {
    expect(isValidGrafanaHttpConfig({ ...config, endpoint: candidate })).toBe(
      true,
    )
  })

  it.each([
    ['non-HTTPS', 'http://otlp-gateway-prod-us.grafana.net/otlp/v1/logs'],
    ['non-443 port', 'https://otlp-gateway-prod-us.grafana.net:8443/otlp/v1/logs'],
    ['credentials', 'https://user:pass@otlp-gateway-prod-us.grafana.net/otlp/v1/logs'],
    ['query', `${endpoint}?source=unsafe`],
    ['fragment', `${endpoint}#unsafe`],
    ['wrong path', 'https://otlp-gateway-prod-us.grafana.net/otlp/v1/logs/'],
    ['empty region', 'https://otlp-gateway-prod-.grafana.net/otlp/v1/logs'],
    ['lookalike host', 'https://otlp-gateway-prod-us.grafana.net.evil.example/otlp/v1/logs'],
    ['private host', 'https://127.0.0.1/otlp/v1/logs'],
  ])('rejects %s endpoint', (_name, candidate) => {
    expect(
      isValidGrafanaHttpConfig({ ...config, endpoint: candidate }),
    ).toBe(false)
  })

  it.each([
    ['Bearer scheme', 'Bearer MTIzNDU2OmdsY19zZWNyZXQ='],
    ['lowercase scheme', 'basic MTIzNDU2OmdsY19zZWNyZXQ='],
    ['two spaces', 'Basic  MTIzNDU2OmdsY19zZWNyZXQ='],
    ['embedded space', 'Basic MTIzNDU2 Om dsY19zZWNyZXQ='],
    ['base64url token', 'Basic MTIzNDU2OmdsY19zZWNyZXQ_'],
    ['bad padding', 'Basic MTIzNDU2OmdsY19zZWNyZXQ==='],
    ['control character', `${authorization}\r\nunsafe`],
    ['placeholder', 'Basic cGxhY2Vob2xkZXI6dG9rZW4='],
    ['short value', 'Basic YTpi'],
    ['missing separator', 'Basic dXNlcm5hbWU='],
    ['empty username', 'Basic OnRva2VuMTIzNDU2'],
    ['empty token', 'Basic dXNlcjEyMzQ1Og=='],
  ])('rejects %s authorization', (_name, candidate) => {
    expect(
      isValidGrafanaHttpConfig({ ...config, authorization: candidate }),
    ).toBe(false)
  })

  it('rejects unknown configuration fields', () => {
    expect(
      isValidGrafanaHttpConfig({ ...config, follow_redirects: true }),
    ).toBe(false)
  })

  it('uses only fixed headers and the SSRF-safe injected transport', async () => {
    const post = vi.fn().mockResolvedValue(202)
    const signal = new AbortController().signal

    await postGrafanaUsageEvent(target, event, signal, {
      lookupAddresses: vi
        .fn()
        .mockResolvedValue([{ address: '8.8.8.8', family: 4 }]),
      post,
    })

    const [url, address, headers, body, postedSignal] = post.mock.calls[0]!
    expect(url.href).toBe(endpoint)
    expect(address).toEqual({ address: '8.8.8.8', family: 4 })
    expect(headers).toEqual({
      authorization,
      'content-type': 'application/json',
      'user-agent': 'ai-gateway-observability-grafana/1',
    })
    expect(body).not.toContain(authorization)
    expect(body).not.toContain('must-not-forward')
    expect(postedSignal).toBe(signal)
  })

  it('rejects duplicate case-insensitive authorization headers before egress', async () => {
    const post = vi.fn()
    await expect(
      postGrafanaUsageEvent(
        {
          ...target,
          headers: { Authorization: authorization, authorization },
        },
        event,
        new AbortController().signal,
        { lookupAddresses: vi.fn(), post },
      ),
    ).rejects.toMatchObject({
      code: 'config_rejected',
      message: 'Grafana Cloud OTLP/HTTP configuration was rejected.',
    })
    expect(post).not.toHaveBeenCalled()
  })

  it('rejects private DNS answers before posting', async () => {
    const post = vi.fn()
    await expect(
      postGrafanaUsageEvent(target, event, new AbortController().signal, {
        lookupAddresses: vi
          .fn()
          .mockResolvedValue([{ address: '10.0.0.1', family: 4 }]),
        post,
      }),
    ).rejects.toMatchObject({ code: 'dns_rejected' })
    expect(post).not.toHaveBeenCalled()
  })

  it('rejects redirects without following them', async () => {
    const post = vi.fn().mockResolvedValue(302)
    await expect(
      postGrafanaUsageEvent(target, event, new AbortController().signal, {
        lookupAddresses: vi
          .fn()
          .mockResolvedValue([{ address: '8.8.8.8', family: 4 }]),
        post,
      }),
    ).rejects.toMatchObject({ code: 'http_rejected', status: 302 })
    expect(post).toHaveBeenCalledOnce()
  })
})
