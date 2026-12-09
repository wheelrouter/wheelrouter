import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const apiKey = 'private-status-cli-key-never-print'
const environment = {
  AI_GATEWAY_API_KEY: apiKey,
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

const publicIncident = {
  body: 'Investigating elevated errors.',
  provider: 'openai',
  resolvedAt: null,
  severity: 'degraded',
  source: 'manual',
  startedAt: '2026-09-24T23:30:00.000Z',
  title: 'Elevated error rate',
}

const managementIncident = {
  body: 'Investigating elevated latency.',
  created_at: '2026-09-25T00:00:00.000Z',
  id: 'incident_01',
  provider: 'openai',
  resolved_at: null,
  severity: 'slow',
  source: 'system',
  started_at: '2026-09-24T23:55:00.000Z',
  status: 'active',
  title: 'Elevated latency',
  updated_at: '2026-09-25T00:01:00.000Z',
}

describe('gateway CLI status commands', () => {
  it('reads the public status root and keeps a bounded safe projection', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/status')
      expect(init?.headers).toEqual({ authorization: `Bearer ${apiKey}` })
      expect(init?.redirect).toBe('error')

      return Response.json({
        generated_at: '2026-09-25T00:00:00.000Z',
        incidents: [{ ...publicIncident, private: 'drop-me' }],
        links: {
          rss: 'https://gateway.example/api/status/rss',
          self: 'https://gateway.example/api/status',
          status_page: 'https://gateway.example/status',
        },
        object: 'status',
        providers: [{
          avgLatencyMs: 842,
          errorRate: 0.25,
          lastSeenAt: '2026-09-24T23:59:00.000Z',
          provider: 'openai',
          requests: 42,
          status: 'degraded',
          totalTokens: 99_999,
          upstream_url: 'https://private-provider.example',
        }],
        summary: {
          avgLatencyMs: 842,
          completedDayRequests: 42,
          errorRate: 0.25,
          systemStatus: 'degraded',
          totalProviders: 1,
        },
        version: 'v1',
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['status'], environment, fetchImpl })

    expect(result.exitCode).toBe(0)
    expect(fetchImpl).toHaveBeenCalledOnce()
    const serialized = JSON.stringify(result)
    expect(serialized).not.toMatch(/private-status-cli-key|drop-me|totalTokens|private-provider/)
    expect(result.output).toEqual(expect.objectContaining({
      object: 'status',
      incidents: [publicIncident],
      providers: [expect.objectContaining({ provider: 'openai', status: 'degraded' })],
    }))
  })

  it('reads filtered management incidents from the API root', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe(
        'http://127.0.0.1:3000/api/v1/status/incidents?limit=5&offset=0&provider=openai&status=active',
      )
      expect(init?.headers).toEqual({ authorization: `Bearer ${apiKey}` })
      return Response.json({
        data: [{ ...managementIncident, raw_error: 'drop-me' }],
        filters: { provider: 'openai', severity: null, status: 'active' },
        has_more: false,
        limit: 5,
        object: 'list',
        offset: 0,
        total: 1,
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['incidents', '--limit', '5', '--provider', 'openai', '--status', 'active'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 0,
      output: {
        data: [managementIncident],
        filters: { provider: 'openai', severity: null, status: 'active' },
        has_more: false,
        limit: 5,
        object: 'list',
        offset: 0,
        total: 1,
      },
    })
    expect(JSON.stringify(result)).not.toMatch(/private-status-cli-key|raw_error|drop-me/)
  })

  it.each([
    ['status', '--extra'],
    ['incidents', '--limit', '0'],
    ['incidents', '--provider', 'OpenAI'],
    ['incidents', '--status', 'unknown'],
  ])('rejects invalid arguments without a request', async (...args) => {
    const fetchImpl = vi.fn() as unknown as typeof fetch

    const result = await runGatewayCli({ args, environment, fetchImpl })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_arguments' } },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
