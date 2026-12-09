import { describe, expect, it } from 'vitest'

import { inspectGatewayCliDoctor } from './gateway-cli-doctor'

describe('inspectGatewayCliDoctor', () => {
  it.each([
    [
      'HTTPS',
      'https://sensitive-host.example/internal',
      'https',
    ],
    ['loopback HTTP', 'http://127.0.0.1:3000', 'loopback_http'],
  ] as const)('reports ready for valid %s configuration', (_label, baseUrl, transport) => {
    const result = inspectGatewayCliDoctor({
      AI_GATEWAY_BASE_URL: baseUrl,
      AI_GATEWAY_API_KEY: 'sk-agw-sensitive-value',
    })

    expect(result).toEqual({
      object: 'gateway_cli_diagnostics',
      ready: true,
      base_url_configured: true,
      api_key_configured: true,
      transport,
      api_version_path: '/v1',
      blocker: null,
      network_requests: 0,
    })
    expect(Object.isFrozen(result)).toBe(true)
  })

  it('reports fixed missing-configuration diagnostics', () => {
    expect(inspectGatewayCliDoctor({})).toEqual({
      object: 'gateway_cli_diagnostics',
      ready: false,
      base_url_configured: false,
      api_key_configured: false,
      transport: 'unknown',
      api_version_path: null,
      blocker: 'base_url_required',
      network_requests: 0,
    })

    expect(
      inspectGatewayCliDoctor({
        AI_GATEWAY_BASE_URL: 'https://gateway.example.com',
      }),
    ).toEqual({
      object: 'gateway_cli_diagnostics',
      ready: false,
      base_url_configured: true,
      api_key_configured: false,
      transport: 'https',
      api_version_path: '/v1',
      blocker: 'api_key_required',
      network_requests: 0,
    })
  })

  it.each([
    ['not a URL', 'base_url_invalid'],
    ['http://private.example.com', 'base_url_http_not_loopback'],
    ['https://user:password@private.example.com', 'base_url_credentials_not_allowed'],
  ] as const)('returns only a fixed blocker for an invalid URL', (baseUrl, blocker) => {
    const secret = 'sk-agw-do-not-reflect'
    const result = inspectGatewayCliDoctor({
      AI_GATEWAY_BASE_URL: baseUrl,
      AI_GATEWAY_API_KEY: secret,
    })
    const serialized = JSON.stringify(result)

    expect(result).toMatchObject({
      ready: false,
      base_url_configured: true,
      api_key_configured: true,
      transport: 'unknown',
      api_version_path: null,
      blocker,
      network_requests: 0,
    })
    expect(serialized).not.toContain(baseUrl)
    expect(serialized).not.toContain('private.example.com')
    expect(serialized).not.toContain(secret)
    expect(serialized).not.toContain('password')
  })

  it('does not expose an invalid API key or valid URL host', () => {
    const baseUrl = 'https://confidential-gateway.example.com/private'
    const apiKey = `sk-agw-${'x'.repeat(512)}`
    const result = inspectGatewayCliDoctor({
      AI_GATEWAY_BASE_URL: baseUrl,
      AI_GATEWAY_API_KEY: apiKey,
    })
    const serialized = JSON.stringify(result)

    expect(result).toEqual({
      object: 'gateway_cli_diagnostics',
      ready: false,
      base_url_configured: true,
      api_key_configured: true,
      transport: 'https',
      api_version_path: '/v1',
      blocker: 'api_key_too_long',
      network_requests: 0,
    })
    expect(serialized).not.toContain('confidential-gateway.example.com')
    expect(serialized).not.toContain(apiKey)
  })

  it('reads only the two CLI environment variables', () => {
    const reads: string[] = []
    const environment = new Proxy(
      {
        AI_GATEWAY_BASE_URL: 'https://gateway.example.com',
        AI_GATEWAY_API_KEY: 'sk-agw-test',
      },
      {
        get(target, property, receiver) {
          reads.push(String(property))
          return Reflect.get(target, property, receiver)
        },
      },
    )

    inspectGatewayCliDoctor(environment)

    expect(reads).toEqual(['AI_GATEWAY_BASE_URL', 'AI_GATEWAY_API_KEY'])
  })
})
