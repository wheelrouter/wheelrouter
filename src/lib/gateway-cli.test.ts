import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const environment = {
  AI_GATEWAY_API_KEY: 'private-test-key-never-print',
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

describe('read-only gateway CLI', () => {
  it('lists only safe model fields and keeps authorization private', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(init?.headers).toEqual({ authorization: 'Bearer private-test-key-never-print' })
      return new Response(JSON.stringify({ data: [{ id: 'openai/gpt', name: 'GPT', context_length: 128000, pricing: { secret: true } }] }))
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['models', '--limit', '1'], environment, fetchImpl })
    expect(result).toEqual({
      exitCode: 0,
      output: { object: 'list', data: [{ id: 'openai/gpt', name: 'GPT', context_length: 128000, object: 'model' }] },
    })
    expect(JSON.stringify(result)).not.toContain('private-test-key-never-print')
    expect(JSON.stringify(result)).not.toContain('pricing')
  })

  it('returns fixed safe failures without making a request', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const result = await runGatewayCli({ args: ['models'], environment: {}, fetchImpl })
    expect(result).toEqual({ exitCode: 1, output: { error: { code: 'base_url_required' } } })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('does not reflect gateway bodies or credentials on HTTP failure', async () => {
    const fetchImpl = vi.fn(async () => new Response('private upstream body', { status: 503 })) as unknown as typeof fetch
    const result = await runGatewayCli({ args: ['models'], environment, fetchImpl })
    expect(result).toEqual({ exitCode: 1, output: { error: { code: 'gateway_response_error', status: 503 } } })
    expect(JSON.stringify(result)).not.toMatch(/private upstream body|private-test-key/)
  })
})
