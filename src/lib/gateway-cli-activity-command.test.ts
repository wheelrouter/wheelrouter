import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const apiKey = 'private-activity-cli-key-never-print'
const environment = {
  AI_GATEWAY_API_KEY: apiKey,
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

const upstreamActivity = {
  byok_usage_inference: 0,
  unknown_cost_requests: 0,
  unknown_byok_cost_requests: 0,
  completion_tokens: 12,
  date: '2026-09-24',
  endpoint_id: '/v1/chat/completions:openai/gpt-4.1-mini',
  model: 'openai/gpt-4.1-mini',
  model_permaslug: 'openai/gpt-4.1-mini',
  prompt_tokens: 8,
  provider_name: 'OpenAI',
  reasoning_tokens: 0,
  requests: 2,
  usage: 0.000004,
}

const safeActivity = {
  byok_usage_inference: 0,
  unknown_cost_requests: 0,
  unknown_byok_cost_requests: 0,
  completion_tokens: 12,
  date: '2026-09-24',
  model: 'openai/gpt-4.1-mini',
  prompt_tokens: 8,
  provider_name: 'OpenAI',
  reasoning_tokens: 0,
  requests: 2,
  usage: 0.000004,
}

describe('gateway CLI activity command', () => {
  it.each([
    { args: ['activity'], limit: 20 },
    { args: ['activity', '--limit', '7'], limit: 7 },
  ])('requests a bounded first page for $args', async ({ args, limit }) => {
    const fetchImpl = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        expect(String(url)).toBe(
          `http://127.0.0.1:3000/v1/activity?limit=${limit}&page=1`,
        )
        expect(init?.method).toBeUndefined()
        expect(init?.headers).toEqual({
          authorization: `Bearer ${apiKey}`,
        })
        expect(init?.redirect).toBe('error')
        expect(init?.signal).toBeInstanceOf(AbortSignal)
        expect(init?.signal?.aborted).toBe(false)
        return Response.json({ data: [upstreamActivity] })
      },
    ) as unknown as typeof fetch

    const result = await runGatewayCli({ args, environment, fetchImpl })

    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(result).toEqual({
      exitCode: 0,
      output: {
        object: 'list',
        data: [safeActivity],
      },
    })
    expect(JSON.stringify(result)).not.toContain(apiKey)
  })

  it('returns only the safe activity projection', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        data: [
          {
            ...upstreamActivity,
            api_key_id: 'excluded-api-key-id',
            workspace_id: 'excluded-workspace-id',
            user_id: 'excluded-user-id',
            generation_id: 'excluded-generation-id',
            prompt: 'excluded-prompt-body',
            completion: 'excluded-completion-body',
            raw_error: 'excluded-raw-error',
            private_metadata: 'excluded-private-metadata',
          },
        ],
        private_envelope_metadata: 'excluded-envelope-metadata',
      }),
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['activity'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 0,
      output: {
        object: 'list',
        data: [safeActivity],
      },
    })
    expect(JSON.stringify(result)).not.toMatch(
      /excluded-|private-activity-cli-key/,
    )
  })

  it.each([
    { args: ['activity', '--limit'] },
    { args: ['activity', '--limit', '0'] },
    { args: ['activity', '--limit', '101'] },
    { args: ['activity', '--limit', '1.5'] },
    { args: ['activity', '--page', '2'] },
    { args: ['activity', '--limit', '2', 'excluded-extra-argument'] },
  ])('rejects invalid arguments without a request or reflection: $args', async ({ args }) => {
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

  it('uses a fixed HTTP failure without reading or reflecting the upstream body', async () => {
    const text = vi.fn(async () => 'excluded-upstream-private-body')
    const fetchImpl = vi.fn(
      async () => ({ ok: false, status: 503, text }),
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['activity'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'gateway_response_error', status: 503 } },
    })
    expect(text).not.toHaveBeenCalled()
    expect(JSON.stringify(result)).not.toMatch(
      /excluded-upstream-private-body|private-activity-cli-key/,
    )
  })

  it.each([
    ['invalid JSON', 'not-json-with-private-content'],
    [
      'malformed activity payload',
      JSON.stringify({
        data: [{ private_metadata: 'excluded-malformed-metadata' }],
      }),
    ],
  ])('uses a fixed invalid-response failure for %s', async (_label, body) => {
    const fetchImpl = vi.fn(async () => new Response(body)) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['activity'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_gateway_response' } },
    })
    expect(JSON.stringify(result)).not.toMatch(
      /not-json-with-private-content|excluded-malformed-metadata|private-activity-cli-key/,
    )
  })
})
