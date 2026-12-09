import { describe, expect, it } from 'vitest'

import {
  GatewayCliConfigError,
  readGatewayCliConfig,
} from './gateway-cli-config'

const API_KEY = 'sk-agw_test-key'

describe('readGatewayCliConfig', () => {
  it('accepts public HTTPS and normalizes the OpenAI-compatible base URL', () => {
    const config = readGatewayCliConfig({
      AI_GATEWAY_BASE_URL: '  https://gateway.example.com/api/  ',
      AI_GATEWAY_API_KEY: `  ${API_KEY}  `,
    })

    expect(config).toEqual({
      baseUrl: 'https://gateway.example.com/api/v1',
      apiKey: API_KEY,
    })
    expect(Object.isFrozen(config)).toBe(true)
  })

  it.each([
    ['localhost', 'http://localhost:3000/', 'http://localhost:3000/v1'],
    ['IPv4', 'http://127.0.0.2:8787/v1/', 'http://127.0.0.2:8787/v1'],
    ['IPv6', 'http://[::1]:8787', 'http://[::1]:8787/v1'],
  ])('accepts %s loopback HTTP', (_label, input, expected) => {
    expect(
      readGatewayCliConfig({
        AI_GATEWAY_BASE_URL: input,
        AI_GATEWAY_API_KEY: API_KEY,
      }).baseUrl,
    ).toBe(expected)
  })

  it.each([
    ['malformed', 'not a URL', 'base_url_invalid'],
    ['private HTTP', 'http://192.168.1.4:3000', 'base_url_http_not_loopback'],
    ['credentials', 'https://user:password@example.com', 'base_url_credentials_not_allowed'],
    ['query', 'https://gateway.example.com?token=value', 'base_url_query_not_allowed'],
    ['fragment', 'https://gateway.example.com#secret', 'base_url_fragment_not_allowed'],
  ] as const)('rejects a base URL containing %s', (_label, input, code) => {
    expectConfigError(
      () =>
        readGatewayCliConfig({
          AI_GATEWAY_BASE_URL: input,
          AI_GATEWAY_API_KEY: API_KEY,
        }),
      code,
    )
  })

  it('rejects missing configuration with fixed errors', () => {
    expectConfigError(
      () => readGatewayCliConfig({ AI_GATEWAY_API_KEY: API_KEY }),
      'base_url_required',
    )
    expectConfigError(
      () =>
        readGatewayCliConfig({
          AI_GATEWAY_BASE_URL: 'https://gateway.example.com',
        }),
      'api_key_required',
    )
  })

  it('never reflects an invalid API key in an error', () => {
    const oversizedSecret = `sensitive-${'x'.repeat(512)}`

    try {
      readGatewayCliConfig({
        AI_GATEWAY_BASE_URL: 'https://gateway.example.com',
        AI_GATEWAY_API_KEY: oversizedSecret,
      })
      throw new Error('Expected configuration parsing to fail.')
    } catch (error) {
      expect(error).toBeInstanceOf(GatewayCliConfigError)
      expect((error as GatewayCliConfigError).code).toBe('api_key_too_long')
      expect((error as Error).message).not.toContain(oversizedSecret)
      expect((error as Error).message).toBe(
        'AI_GATEWAY_API_KEY must be at most 512 characters.',
      )
    }
  })

  it('reads only the two CLI environment variables', () => {
    const reads: string[] = []
    const environment = new Proxy(
      {
        AI_GATEWAY_BASE_URL: 'https://gateway.example.com/v1',
        AI_GATEWAY_API_KEY: API_KEY,
      },
      {
        get(target, property, receiver) {
          reads.push(String(property))
          return Reflect.get(target, property, receiver)
        },
      },
    )

    readGatewayCliConfig(environment)

    expect(reads).toEqual(['AI_GATEWAY_BASE_URL', 'AI_GATEWAY_API_KEY'])
  })
})

function expectConfigError(
  action: () => unknown,
  expectedCode: GatewayCliConfigError['code'],
) {
  try {
    action()
    throw new Error('Expected configuration parsing to fail.')
  } catch (error) {
    expect(error).toBeInstanceOf(GatewayCliConfigError)
    expect((error as GatewayCliConfigError).code).toBe(expectedCode)
  }
}
