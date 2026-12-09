import {describe, expect, it, vi} from 'vitest'

import {runGatewayCli} from '../../scripts/ai-gateway-cli'

const environment = {
  AI_GATEWAY_API_KEY: 'private-dataset-key',
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

describe('gateway CLI dataset commands', () => {
  const meta = {as_of: '2026-09-25T00:00:00.000Z', citation: 'Local dataset', end_date: '2026-09-24', source: 'AI Gateway', start_date: '2026-09-01', version: '1'}
  it('requests app rankings from the root dataset path and projects safe fields', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/datasets/app-rankings?limit=2')
      return Response.json({data: [{
        app_id: 42, app_name: 'Safe app', rank: 1,
        top_model: 'vendor/model', top_model_tokens: '10',
        top_provider: 'vendor', top_provider_tokens: '10',
        total_requests: 2, total_tokens: '10', secret: 'never-print',
      }], meta: {private: true}})
    }) as unknown as typeof fetch
    const result = await runGatewayCli({args: ['apps', '--limit', '2'], environment, fetchImpl})
    expect(result).toEqual({exitCode: 0, output: {object: 'list', data: [{
      app_name: 'Safe app', rank: 1, top_model: 'vendor/model', top_model_tokens: '10',
      top_provider: 'vendor', top_provider_tokens: '10', total_requests: 2, total_tokens: '10',
    }]}})
    expect(JSON.stringify(result)).not.toMatch(/never-print|app_id|private-dataset-key/)
  })

  it('requests daily rankings with a validated date window', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/datasets/rankings-daily?limit=5&start_date=2026-09-01&end_date=2026-09-02')
      return Response.json({
        data: [{date: '2026-09-01', model_permaslug: 'other', total_tokens: '0', private: 'drop'}],
        meta: {as_of: '2026-09-03T00:00:00.000Z', citation: 'Local dataset', end_date: '2026-09-02', source: 'AI Gateway', start_date: '2026-09-01', version: '1'},
      })
    }) as unknown as typeof fetch
    const result = await runGatewayCli({args: ['rankings', '--limit', '5', '--start-date', '2026-09-01', '--end-date', '2026-09-02'], environment, fetchImpl})
    expect(result.exitCode).toBe(0)
    expect(JSON.stringify(result)).not.toMatch(/"private"|private-dataset-key/)
  })

  it.each([
    ['apps-daily', 'datasets/apps-daily', {app_categories: ['coding'], app_title: 'App', app_url: 'https://example.com', date: '2026-09-24', requests: '2', total_tokens: '10'}],
    ['providers-daily', 'datasets/providers-daily', {avg_latency_ms: '120', date: '2026-09-24', errors: '0', provider: 'openai', requests: '2', total_tokens: '10'}],
  ] as const)('routes %s to its root dataset endpoint', async (command, path, row) => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(`http://127.0.0.1:3000/${path}?limit=3`)
      return Response.json({data: [row], meta})
    }) as unknown as typeof fetch
    const result = await runGatewayCli({args: [command, '--limit', '3'], environment, fetchImpl})
    expect(result.exitCode).toBe(0)
  })

  it.each([
    ['apps', '--start-date', '2026-09-01'],
    ['apps', '--limit', '0'],
    ['rankings', '--limit', '101'],
    ['rankings', '--unknown', 'secret-argument'],
  ])('rejects invalid arguments without a request', async (...args) => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const result = await runGatewayCli({args, environment, fetchImpl})
    expect(result).toEqual({exitCode: 1, output: {error: {code: 'invalid_arguments'}}})
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(JSON.stringify(result)).not.toContain('secret-argument')
  })
})
