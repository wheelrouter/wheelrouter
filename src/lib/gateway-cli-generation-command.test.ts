import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const apiKey = 'test-generation-cli-key-never-print'
const environment = {
  AI_GATEWAY_API_KEY: apiKey,
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

const generationId = 'usage/with spaces?and=&unicode-雪'
const safeGeneration = {
  id: generationId,
  created_at: '2026-09-24T18:00:00.000Z',
  model: 'openai/gpt-4.1-mini',
  provider_name: 'openai',
  streamed: false,
  cancelled: false,
  is_byok: false,
  finish_reason: 'stop',
  tokens_prompt: 120,
  tokens_completion: 40,
  total_cost_micro_usd: 321,
}

describe('gateway CLI generation command', () => {
  it('requests the URL-encoded generation id with authorization, redirect protection, and a timeout', async () => {
    const fetchImpl = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        expect(String(url)).toBe(
          `http://127.0.0.1:3000/v1/generation?id=${encodeURIComponent(generationId)}`,
        )
        expect(init?.method).toBeUndefined()
        expect(init?.headers).toEqual({ authorization: `Bearer ${apiKey}` })
        expect(init?.redirect).toBe('error')
        expect(init?.signal).toBeInstanceOf(AbortSignal)
        expect(init?.signal?.aborted).toBe(false)
        return Response.json({ data: safeGeneration })
      },
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['generation', '--id', generationId],
      environment,
      fetchImpl,
    })

    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(result).toEqual({ exitCode: 0, output: { data: safeGeneration } })
    expect(JSON.stringify(result)).not.toContain(apiKey)
  })

  it('returns only the safe generation projection', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        data: {
          ...safeGeneration,
          api_key_id: 'excluded-api-key-id',
          upstream_id: 'excluded-upstream-id',
          byok_credential_id: 'excluded-credential-id',
          route_attempts: [{ upstreamId: 'excluded-attempt-id' }],
          provider_responses: [{ upstream_id: 'excluded-provider-response' }],
          trace_id: 'excluded-trace-id',
          session_id: 'excluded-session-id',
          parent_span_id: 'excluded-parent-span-id',
          origin: 'https://excluded-origin.example',
          error: 'excluded-raw-error',
          prompt: 'excluded-prompt-body',
          completion: 'excluded-completion-body',
          private_metadata: 'excluded-private-metadata',
        },
        internal_metadata: 'excluded-envelope-metadata',
      }),
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['generation', '--id', generationId],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({ exitCode: 0, output: { data: safeGeneration } })
    expect(JSON.stringify(result)).not.toMatch(
      /excluded-|test-generation-cli-key/,
    )
  })

  it('uses a fixed HTTP failure without reading or reflecting the upstream body, key, or id', async () => {
    const text = vi.fn(async () => 'excluded-upstream-private-body')
    const fetchImpl = vi.fn(
      async () => ({ ok: false, status: 503, text }),
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['generation', '--id', generationId],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'gateway_response_error', status: 503 } },
    })
    expect(text).not.toHaveBeenCalled()
    expect(JSON.stringify(result)).not.toMatch(
      /excluded-upstream-private-body|test-generation-cli-key|usage\/with spaces/,
    )
  })

  it.each([
    ['invalid JSON', 'not-json-with-private-content'],
    [
      'malformed generation payload',
      JSON.stringify({
        data: {
          id: generationId,
          private_metadata: 'excluded-malformed-metadata',
        },
      }),
    ],
  ])('uses a fixed invalid-response failure for %s', async (_label, body) => {
    const fetchImpl = vi.fn(async () => new Response(body)) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['generation', '--id', generationId],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_gateway_response' } },
    })
    expect(JSON.stringify(result)).not.toMatch(
      /not-json-with-private-content|excluded-malformed-metadata|test-generation-cli-key|usage\/with spaces/,
    )
  })

  it.each([
    {
      label: 'redirect rejection',
      error: new TypeError('excluded redirect location'),
    },
    {
      label: 'timeout rejection',
      error: new DOMException('excluded timeout detail', 'TimeoutError'),
    },
  ])('uses a fixed request failure for $label', async ({ error }) => {
    const fetchImpl = vi.fn(async () => {
      throw error
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['generation', '--id', generationId],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'request_failed' } },
    })
    expect(JSON.stringify(result)).not.toMatch(
      /excluded redirect location|excluded timeout detail|test-generation-cli-key|usage\/with spaces/,
    )
  })

  it.each([
    { args: ['generation'] },
    { args: ['generation', '--id'] },
    { args: ['generation', '--id', ''] },
    { args: ['generation', '--id', 'a'.repeat(201)] },
    { args: ['generation', '--id', 'usage_with\ncontrol'] },
    { args: ['generation', '--id', 'usage_with\u0000control'] },
    { args: ['generation', '--generation-id', 'usage_123'] },
    { args: ['generation', '--id', 'usage_123', 'extra'] },
  ])('rejects invalid arguments without making a request: $args', async ({ args }) => {
    const fetchImpl = vi.fn() as unknown as typeof fetch

    const result = await runGatewayCli({ args, environment, fetchImpl })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_arguments' } },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(JSON.stringify(result)).not.toContain(apiKey)
    for (const argument of args.filter(Boolean)) {
      expect(JSON.stringify(result)).not.toContain(argument)
    }
  })

  it.each(['a', 'a'.repeat(200)])('accepts an id at the %s-character boundary', async (id) => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ data: { ...safeGeneration, id } }),
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['generation', '--id', id],
      environment,
      fetchImpl,
    })

    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(result).toEqual({
      exitCode: 0,
      output: { data: { ...safeGeneration, id } },
    })
  })
})
