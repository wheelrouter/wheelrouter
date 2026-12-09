import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const environment = {
  AI_GATEWAY_API_KEY: 'private-management-key',
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

describe('gateway CLI operational commands', () => {
  it('returns aggregate cache analytics', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/v1/cache/analytics')
      return Response.json({
        active_entries: 1,
        cache_hit_rate_30d: 0.5,
        cache_hits_30d: 1,
        cache_write_tokens_30d: 20,
        cached_tokens_30d: 10,
        object: 'response_cache.analytics',
        requests_30d: 2,
        savings_30d: 0.000001,
        savings_micro_usd_30d: 1,
        stored_entries: 1,
        total_stored_hits: 1,
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['cache-analytics'], environment, fetchImpl })
    expect(result).toEqual({ exitCode: 0, output: expect.objectContaining({ requests_30d: 2 }) })
  })

  it('returns only aggregate ZDR availability', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/v1/endpoints/zdr')
      return Response.json({ data: [] })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['zdr'], environment, fetchImpl })
    expect(result).toEqual({
      exitCode: 0,
      output: {
        endpoint_count: 0,
        model_count: 0,
        object: 'zdr.workspace_status',
        provider_count: 0,
        status: 'unavailable',
      },
    })
  })

  it('fails closed when Provider preflight is blocked without sending Provider traffic', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const value = String(url)
      if (value === 'http://127.0.0.1:3000/api/readiness') {
        return Response.json({
          checked_at: '2026-09-25T00:00:00.000Z',
          checks: { database: 'ready', server: 'ready' },
          commit: 'abcdef1',
          object: 'deployment_readiness',
          status: 'ready',
        })
      }
      expect(value).toBe('http://127.0.0.1:3000/api/v1/provider-channels')
      return Response.json({ data: [], object: 'list' })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['provider-preflight'], environment, fetchImpl })
    expect(result.exitCode).toBe(1)
    expect(result.output).toEqual(expect.objectContaining({
      provider_traffic_sent: false,
      status: 'blocked',
    }))
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it.each(['cache-analytics', 'zdr', 'provider-preflight'])(
    'rejects extra arguments for %s before I/O',
    async (command) => {
      const fetchImpl = vi.fn() as unknown as typeof fetch
      const result = await runGatewayCli({ args: [command, '--unsafe'], environment, fetchImpl })
      expect(result).toEqual({ exitCode: 1, output: { error: { code: 'invalid_arguments' } } })
      expect(fetchImpl).not.toHaveBeenCalled()
    },
  )
})
