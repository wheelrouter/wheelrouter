import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const apiKey = 'private-current-key-cli-secret-never-print'
const environment = {
  AI_GATEWAY_API_KEY: apiKey,
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

const safeCurrentKey = {
  object: 'key',
  name: 'Production key',
  status: 'active',
  disabled: false,
  expires_at: null,
  last_used_at: '2026-09-24T20:00:00.000Z',
  can_manage_keys: false,
  is_free_tier: false,
  include_byok_in_limit: false,
  model_count: 3,
  limit_micro_usd: 20_000_000,
  limit_remaining_micro_usd: 15_000_000,
  limit_exhausted: false,
  limit_reset: 'monthly',
  credits: { balance_micro_usd: 99_000_000 },
  rate_limit: {
    requests_per_minute: 60,
    remaining: 58,
    reset_seconds: 30,
  },
  quota: {
    daily_request_limit: 500,
    daily_requests_used: 12,
    daily_requests_remaining: 488,
    monthly_cost_limit_micro_usd: 20_000_000,
    monthly_cost_used_micro_usd: 5_000_000,
    monthly_cost_remaining_micro_usd: 15_000_000,
    unknown_cost_requests: 0,
  },
}

const upstreamCurrentKey = {
  ...safeCurrentKey,
  is_management_key: false,
  is_provisioning_key: false,
  include_byok_usage_in_limits: false,
  allowed_models: ['openai/gpt-5', 'anthropic/claude-sonnet-4'],
  byok_usage: 1.25,
  byok_usage_daily: 0.25,
  byok_usage_monthly: 1.25,
  byok_usage_weekly: 0.75,
  creator_user_id: 'private-creator-user-id',
  credits: { ...safeCurrentKey.credits, secret: 'private-credit-secret' },
  data: {
    creator_user_id: 'private-nested-creator-id',
    label: 'private nested label',
    usage: 5,
  },
  limit: 20,
  limit_remaining: 15,
  monthly_budget: {
    budget_micro_usd: 20_000_000,
    known_used_micro_usd: 5_000_000,
    remaining_micro_usd: 15_000_000,
  },
  quota: {
    ...safeCurrentKey.quota,
    known_monthly_cost_used_micro_usd: 5_000_000,
  },
  rate_limit: { ...safeCurrentKey.rate_limit },
  secret: 'private-upstream-key-secret',
  usage: {
    all_time: { cost_micro_usd: 5_000_000, requests: 20 },
  },
  usage_breakdown: {
    top_models: [{ model: 'private-model-usage', requests: 10 }],
    top_providers: [{ provider: 'private-provider-usage', requests: 10 }],
  },
}

describe('gateway CLI key command', () => {
  it('sends an exact authenticated GET to /v1/key with redirect protection and a timeout', async () => {
    const fetchImpl = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        expect(String(url)).toBe('http://127.0.0.1:3000/v1/key')
        expect(init?.method).toBeUndefined()
        expect(init?.headers).toEqual({ authorization: `Bearer ${apiKey}` })
        expect(init?.redirect).toBe('error')
        expect(init?.signal).toBeInstanceOf(AbortSignal)
        expect(init?.signal?.aborted).toBe(false)
        return Response.json(upstreamCurrentKey)
      },
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['key'],
      environment,
      fetchImpl,
    })

    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(result).toEqual({ exitCode: 0, output: safeCurrentKey })
    expect(JSON.stringify(result)).not.toContain(apiKey)
  })

  it('returns only the fixed safe projection', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json(upstreamCurrentKey),
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['key'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({ exitCode: 0, output: safeCurrentKey })
    const serialized = JSON.stringify(result)
    expect(serialized).not.toMatch(
      /private-creator|private-credit|private nested|private-upstream|private-model|private-provider|private-current-key/,
    )
    expect(serialized).not.toMatch(
      /allowed_models|creator_user_id|monthly_budget|secret|usage_breakdown|byok_usage|"usage"/,
    )
  })

  it.each([
    ['key', '--limit', '1'],
    ['key', '--verbose'],
    ['key', 'extra-private-argument'],
  ])('rejects arguments without making a request: %j', async (...args) => {
    const fetchImpl = vi.fn() as unknown as typeof fetch

    const result = await runGatewayCli({ args, environment, fetchImpl })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_arguments' } },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(JSON.stringify(result)).not.toMatch(
      /private-current-key-cli-secret|extra-private-argument/,
    )
  })

  it('uses a fixed HTTP failure without reading or reflecting the upstream body', async () => {
    const text = vi.fn(async () => 'private current-key failure body')
    const fetchImpl = vi.fn(
      async () => ({ ok: false, status: 503, text }),
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['key'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'gateway_response_error', status: 503 } },
    })
    expect(text).not.toHaveBeenCalled()
    expect(JSON.stringify(result)).not.toMatch(
      /private current-key failure body|private-current-key-cli-secret/,
    )
  })

  it.each([
    ['invalid JSON', 'not-current-key-json'],
    [
      'malformed current-key payload',
      JSON.stringify({
        ...upstreamCurrentKey,
        model_count: 'three',
        secret: 'private-malformed-current-key-secret',
      }),
    ],
    [
      'nested-only current-key payload',
      JSON.stringify({
        data: upstreamCurrentKey,
        secret: 'private-nested-only-secret',
      }),
    ],
  ])('uses a fixed invalid-response failure for %s', async (_label, body) => {
    const fetchImpl = vi.fn(async () => new Response(body)) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['key'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_gateway_response' } },
    })
    expect(JSON.stringify(result)).not.toMatch(
      /not-current-key-json|private-malformed|private-nested-only|private-current-key-cli-secret/,
    )
  })
})
