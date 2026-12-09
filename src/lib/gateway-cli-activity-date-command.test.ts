import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const apiKey = 'private-activity-date-key-never-print'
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

describe('gateway CLI activity date filter', () => {
  it.each([
    {
      args: ['activity', '--date', '2026-09-24'],
      expectedUrl:
        'http://127.0.0.1:3000/v1/activity?limit=20&page=1&date=2026-09-24',
    },
    {
      args: ['activity', '--date', '2026-09-24', '--limit', '7'],
      expectedUrl:
        'http://127.0.0.1:3000/v1/activity?limit=7&page=1&date=2026-09-24',
    },
    {
      args: ['activity', '--limit', '7', '--date', '2026-09-24'],
      expectedUrl:
        'http://127.0.0.1:3000/v1/activity?limit=7&page=1&date=2026-09-24',
    },
  ])('requests the exact encoded first-page URL for $args', async ({ args, expectedUrl }) => {
    const fetchImpl = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        expect(String(url)).toBe(expectedUrl)
        expect(init?.headers).toEqual({
          authorization: `Bearer ${apiKey}`,
        })
        expect(init?.redirect).toBe('error')
        expect(init?.signal).toBeInstanceOf(AbortSignal)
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

  it.each([
    ['missing date value', ['activity', '--date']],
    ['non-padded date', ['activity', '--date', '2026-9-24']],
    ['invalid separator', ['activity', '--date', '2026/09/24']],
    ['impossible day', ['activity', '--date', '2026-02-30']],
    ['non-leap-year day', ['activity', '--date', '2025-02-29']],
    [
      'duplicate dates',
      ['activity', '--date', '2026-09-24', '--date', '2026-09-25'],
    ],
    [
      'duplicate limits',
      ['activity', '--limit', '7', '--limit', '8', '--date', '2026-09-24'],
    ],
  ])('rejects %s without making a request', async (_label, args) => {
    const fetchImpl = vi.fn() as unknown as typeof fetch

    const result = await runGatewayCli({ args, environment, fetchImpl })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_arguments' } },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(JSON.stringify(result)).not.toContain(apiKey)
  })

  it('does not reflect hostile arguments or the API key', async () => {
    const hostileDate = '2026-09-24&api_key=hostile-date-secret'
    const hostileExtra = '<script>hostile-extra-secret</script>'
    const args = [
      'activity',
      '--date',
      hostileDate,
      '--limit',
      '7',
      hostileExtra,
    ]
    const fetchImpl = vi.fn() as unknown as typeof fetch

    const result = await runGatewayCli({ args, environment, fetchImpl })
    const serialized = JSON.stringify(result)

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_arguments' } },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(serialized).not.toContain(apiKey)
    expect(serialized).not.toContain(hostileDate)
    expect(serialized).not.toContain(hostileExtra)
  })
})
