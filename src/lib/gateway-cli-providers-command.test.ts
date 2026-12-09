import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const apiKey = 'private-providers-cli-key-never-print'
const environment = {
  AI_GATEWAY_API_KEY: apiKey,
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

const upstreamProvider = {
  slug: 'openai',
  name: 'OpenAI',
  datacenters: ['US'],
  headquarters: 'US',
  data_policy: 'configurable',
  model_count: 12,
  may_log_prompts: true,
  may_train_on_data: false,
  runtime_ready: true,
  description: 'private provider description',
  privacy_policy_url: 'https://private-provider.example/privacy',
  terms_of_service_url: 'https://private-provider.example/terms',
  status_page_url: 'https://private-provider.example/status',
  api_url: 'https://private-provider.example/v1',
  secret: 'private-upstream-provider-secret',
  arbitrary_private_field: 'private-provider-extra-value',
}

const safeProvider = {
  slug: upstreamProvider.slug,
  name: upstreamProvider.name,
  datacenters: ['US'],
  headquarters: 'US',
  data_policy: 'configurable',
  model_count: 12,
  may_log_prompts: true,
  may_train_on_data: false,
  runtime_ready: null,
}

describe('gateway CLI providers command', () => {
  it.each([
    { args: ['providers'], limit: 20 },
    { args: ['providers', '--limit', '7'], limit: 7 },
  ])('requests providers and applies the bounded limit for $args', async ({ args, limit }) => {
    const fetchImpl = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        expect(String(url)).toBe('http://127.0.0.1:3000/v1/providers')
        expect(init?.method).toBeUndefined()
        expect(init?.headers).toEqual({
          authorization: `Bearer ${apiKey}`,
        })
        expect(init?.redirect).toBe('error')
        expect(init?.signal).toBeInstanceOf(AbortSignal)
        expect(init?.signal?.aborted).toBe(false)

        return Response.json({
          data: Array.from({ length: 25 }, (_, index) => ({
            ...upstreamProvider,
            slug: `provider-${index + 1}`,
            name: `Provider ${index + 1}`,
          })),
        })
      },
    ) as unknown as typeof fetch

    const result = await runGatewayCli({ args, environment, fetchImpl })

    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(result).toEqual({
      exitCode: 0,
      output: {
        object: 'list',
        data: Array.from({ length: limit }, (_, index) => ({
          ...safeProvider,
          slug: `provider-${index + 1}`,
          name: `Provider ${index + 1}`,
        })),
      },
    })
    expect(JSON.stringify(result)).not.toContain(apiKey)
  })

  it('returns only the fixed safe provider projection', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        data: [upstreamProvider],
        private_metadata: 'private-provider-list-metadata',
      }),
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['providers'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 0,
      output: {
        object: 'list',
        data: [safeProvider],
      },
    })

    const serialized = JSON.stringify(result)
    expect(serialized).not.toMatch(
      /private-provider\.example|private provider description|private-upstream-provider-secret|private-provider-extra-value|private-provider-list-metadata|private-providers-cli-key/,
    )
    expect(serialized).not.toMatch(
      /privacy_policy_url|terms_of_service_url|status_page_url|api_url|description|secret|arbitrary_private_field/,
    )
  })

  it('does not trust an upstream runtime readiness claim', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ data: [upstreamProvider] }),
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['providers', '--limit', '1'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 0,
      output: { object: 'list', data: [safeProvider] },
    })
    expect(result.output).not.toEqual(
      expect.objectContaining({ runtime_ready: true }),
    )
  })

  it('uses a fixed HTTP failure without reading or reflecting the upstream body', async () => {
    const text = vi.fn(async () => 'private provider failure body')
    const fetchImpl = vi.fn(
      async () => ({ ok: false, status: 503, text }),
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['providers'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'gateway_response_error', status: 503 } },
    })
    expect(text).not.toHaveBeenCalled()
    expect(JSON.stringify(result)).not.toMatch(
      /private provider failure body|private-providers-cli-key/,
    )
  })

  it.each([
    ['invalid JSON', 'not-provider-json'],
    [
      'malformed provider payload',
      JSON.stringify({
        data: [{ name: 'Missing slug', secret: 'private-malformed-secret' }],
      }),
    ],
  ])('uses a fixed invalid-response failure for %s', async (_label, body) => {
    const fetchImpl = vi.fn(async () => new Response(body)) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['providers'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_gateway_response' } },
    })
    expect(JSON.stringify(result)).not.toMatch(
      /not-provider-json|Missing slug|private-malformed-secret|private-providers-cli-key/,
    )
  })

  it.each([
    { args: ['providers', '--limit'] },
    { args: ['providers', '--limit', '0'] },
    { args: ['providers', '--limit', '101'] },
    { args: ['providers', '--limit', '1.5'] },
    { args: ['providers', '--offset', '1'] },
    { args: ['providers', '--limit', '2', 'extra-private-argument'] },
    { args: ['providers', '--limit', '2', '--limit', '3'] },
  ])('rejects invalid arguments without making a request: $args', async ({ args }) => {
    const fetchImpl = vi.fn() as unknown as typeof fetch

    const result = await runGatewayCli({ args, environment, fetchImpl })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_arguments' } },
    })
    expect(fetchImpl).not.toHaveBeenCalled()

    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain(apiKey)
    expect(serialized).not.toContain('extra-private-argument')
  })
})
