import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const apiKey = 'private-runtime-cli-key-never-print'
const environment = {
  AI_GATEWAY_API_KEY: apiKey,
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

describe('gateway CLI runtime read commands', () => {
  it('reads safe deployment liveness from the API root', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/health')
      return Response.json({
        checked_at: '2026-09-25T01:00:00.000Z',
        commit: 'abcdef1234567',
        internal_host: 'private.example',
        object: 'deployment_liveness',
        status: 'ok',
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['health'], environment, fetchImpl })

    expect(result).toEqual({
      exitCode: 0,
      output: {
        checked_at: '2026-09-25T01:00:00.000Z',
        commit: 'abcdef1234567',
        object: 'deployment_liveness',
        status: 'ok',
      },
    })
    expect(JSON.stringify(result)).not.toMatch(/private\.example|private-runtime-cli-key/)
  })

  it.each([
    { database: 'ready', exitCode: 0, httpStatus: 200, status: 'ready' },
    { database: 'unavailable', exitCode: 1, httpStatus: 503, status: 'unavailable' },
  ] as const)('reads safe readiness for $status', async ({ database, exitCode, httpStatus, status }) => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/readiness')
      return Response.json({
        checked_at: '2026-09-25T01:00:00.000Z',
        checks: { database, server: 'ready' },
        commit: null,
        database_url: 'postgres://private',
        object: 'deployment_readiness',
        status,
      }, { status: httpStatus })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['readiness'], environment, fetchImpl })

    expect(result).toEqual({
      exitCode,
      output: {
        checked_at: '2026-09-25T01:00:00.000Z',
        checks: { database, server: 'ready' },
        commit: null,
        object: 'deployment_readiness',
        status,
      },
    })
    expect(JSON.stringify(result)).not.toContain('postgres://private')
  })

  it('reads bounded model catalog counts from the API root', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/v1/models/count')
      expect(init?.headers).toEqual({ authorization: `Bearer ${apiKey}` })
      return Response.json({
        data: { aliases: 4, count: 12, filtered: true, providers: 3, total: 20 },
        internal_catalog_path: '/private/catalog.json',
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['model-count'], environment, fetchImpl })

    expect(result).toEqual({
      exitCode: 0,
      output: { data: { aliases: 4, count: 12, filtered: true, providers: 3, total: 20 } },
    })
    expect(JSON.stringify(result)).not.toMatch(/private\/catalog|private-runtime-cli-key/)
  })

  it.each(['health', 'readiness', 'model-count'])(
    'rejects extra %s arguments before I/O',
    async (command) => {
      const fetchImpl = vi.fn() as unknown as typeof fetch
      const result = await runGatewayCli({
        args: [command, '--private-extra'],
        environment,
        fetchImpl,
      })

      expect(result).toEqual({
        exitCode: 1,
        output: { error: { code: 'invalid_arguments' } },
      })
      expect(fetchImpl).not.toHaveBeenCalled()
    },
  )
})
