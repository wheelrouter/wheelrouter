import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const expectedFields = [
  'api_key_configured',
  'api_version_path',
  'base_url_configured',
  'blocker',
  'network_requests',
  'object',
  'ready',
  'transport',
]

describe('gateway CLI doctor command', () => {
  it('returns safe diagnostics without credentials and makes no request', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response('excluded-upstream-response'),
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['doctor'],
      environment: {},
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: {
        object: 'gateway_cli_diagnostics',
        ready: false,
        base_url_configured: false,
        api_key_configured: false,
        transport: 'unknown',
        api_version_path: null,
        blocker: 'base_url_required',
        network_requests: 0,
      },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(Object.keys(result.output as object).sort()).toEqual(expectedFields)
    expect(JSON.stringify(result)).not.toContain('excluded-upstream-response')
  })

  it.each([
    {
      label: 'HTTPS',
      baseUrl: 'https://private-gateway.example/internal',
      transport: 'https',
    },
    {
      label: 'loopback HTTP',
      baseUrl: 'http://127.0.0.1:43123/internal',
      transport: 'loopback_http',
    },
  ])(
    'reports ready for a valid $label configuration without exposing it',
    async ({ baseUrl, transport }) => {
      const apiKey = 'doctor-secret-api-key-never-print'
      const fetchImpl = vi.fn(async () =>
        new Response('excluded-upstream-response'),
      ) as unknown as typeof fetch

      const result = await runGatewayCli({
        args: ['doctor'],
        environment: {
          AI_GATEWAY_API_KEY: apiKey,
          AI_GATEWAY_BASE_URL: baseUrl,
        },
        fetchImpl,
      })

      expect(result).toEqual({
        exitCode: 0,
        output: {
          object: 'gateway_cli_diagnostics',
          ready: true,
          base_url_configured: true,
          api_key_configured: true,
          transport,
          api_version_path: '/v1',
          blocker: null,
          network_requests: 0,
        },
      })
      expect(fetchImpl).not.toHaveBeenCalled()
      expect(Object.keys(result.output as object).sort()).toEqual(expectedFields)

      const serialized = JSON.stringify(result)
      expect(serialized).not.toContain(apiKey)
      expect(serialized).not.toContain(baseUrl)
      expect(serialized).not.toContain(new URL(baseUrl).hostname)
      expect(serialized).not.toContain('excluded-upstream-response')
    },
  )

  it.each([
    {
      label: 'an invalid URL',
      baseUrl: 'not-a-url-private-input',
      blocker: 'base_url_invalid',
      baseUrlConfigured: true,
      apiKeyConfigured: true,
      transport: 'unknown',
      apiVersionPath: null,
    },
    {
      label: 'a non-loopback HTTP URL',
      baseUrl: 'http://private-internal-host.example/v1',
      blocker: 'base_url_http_not_loopback',
      baseUrlConfigured: true,
      apiKeyConfigured: true,
      transport: 'unknown',
      apiVersionPath: null,
    },
    {
      label: 'a missing API key',
      baseUrl: 'https://private-gateway.example/v1',
      blocker: 'api_key_required',
      baseUrlConfigured: true,
      apiKeyConfigured: false,
      transport: 'https',
      apiVersionPath: '/v1',
    },
  ])(
    'returns a fixed diagnostic for $label without reflecting raw configuration',
    async ({
      apiKeyConfigured,
      apiVersionPath,
      baseUrl,
      baseUrlConfigured,
      blocker,
      transport,
    }) => {
      const apiKey = apiKeyConfigured
        ? 'doctor-invalid-config-key-never-print'
        : undefined
      const fetchImpl = vi.fn(async () =>
        new Response('excluded-upstream-response'),
      ) as unknown as typeof fetch

      const result = await runGatewayCli({
        args: ['doctor'],
        environment: {
          AI_GATEWAY_API_KEY: apiKey,
          AI_GATEWAY_BASE_URL: baseUrl,
        },
        fetchImpl,
      })

      expect(result).toEqual({
        exitCode: 1,
        output: {
          object: 'gateway_cli_diagnostics',
          ready: false,
          base_url_configured: baseUrlConfigured,
          api_key_configured: apiKeyConfigured,
          transport,
          api_version_path: apiVersionPath,
          blocker,
          network_requests: 0,
        },
      })
      expect(fetchImpl).not.toHaveBeenCalled()
      expect(Object.keys(result.output as object).sort()).toEqual(expectedFields)

      const serialized = JSON.stringify(result)
      expect(serialized).not.toContain(baseUrl)
      expect(serialized).not.toContain('private-gateway.example')
      expect(serialized).not.toContain('private-internal-host.example')
      expect(serialized).not.toContain('not-a-url-private-input')
      if (apiKey) expect(serialized).not.toContain(apiKey)
      expect(serialized).not.toContain('excluded-upstream-response')
    },
  )

  it.each([
    ['doctor', '--verbose'],
    ['doctor', '--url', 'https://private-argument.example'],
  ])('rejects extra arguments without a request or reflection: %j', async (...args) => {
    const fetchImpl = vi.fn(async () =>
      new Response('excluded-upstream-response'),
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args,
      environment: {
        AI_GATEWAY_API_KEY: 'doctor-argument-key-never-print',
        AI_GATEWAY_BASE_URL: 'https://private-gateway.example/v1',
      },
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_arguments' } },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(JSON.stringify(result)).not.toMatch(
      /private-argument|private-gateway|doctor-argument-key|excluded-upstream/,
    )
  })
})
