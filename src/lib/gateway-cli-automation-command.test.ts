import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const environment = {
  AI_GATEWAY_API_KEY: 'private-management-key',
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

describe('gateway CLI automation runtime commands', () => {
  it('reports missing invited-account credentials without requiring gateway config', async () => {
    const result = await runGatewayCli({
      args: ['auth-smoke-preflight'],
      environment: {},
      fetchImpl: vi.fn() as unknown as typeof fetch,
    })
    expect(result).toEqual({
      exitCode: 1,
      output: expect.objectContaining({
        account_creation_attempted: false,
        auth_bypass_used: false,
        missing_variables: ['SMOKE_AUTH_EMAIL', 'SMOKE_AUTH_PASSWORD'],
        status: 'blocked',
      }),
    })
  })

  it.each([
    ['automation-runtime-manifest', 'format=runtime-manifest'],
    ['automation-runtime-blockers', 'format=runtime-blockers'],
    ['automation-remediation-plan', 'severity=warning&format=runtime-remediation-plan'],
  ])('wires %s to its authenticated read-only endpoint', async (command, query) => {
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe(`http://127.0.0.1:3000/api/billing/support-tickets?${query}`)
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer private-management-key')
      expect(init).toMatchObject({ method: 'GET', redirect: 'error' })
      return new Response('{}', {
        headers: command === 'automation-runtime-blockers'
          ? { 'content-type': 'application/vnd.ai-gateway.runtime-blockers+json' }
          : { 'content-type': 'application/json' },
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: [command], environment, fetchImpl })
    expect(result.exitCode).toBe(1)
    expect(result.output).toEqual({ error: { code: expect.stringMatching(/invalid.*response/) } })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(result)).not.toContain('private-management-key')
  })

  it.each([
    ['automation-next-input', 'format=next-input', 'application/vnd.ai-gateway.automation-next-input+json'],
    ['automation-work-order', 'format=work-order', 'application/vnd.ai-gateway.automation-work-order+json'],
  ])('wires %s to its authenticated endpoint', async (command, query, contentType) => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(`http://127.0.0.1:3000/api/billing/support-tickets?${query}`)
      return new Response('{}', { headers: { 'content-type': contentType } })
    }) as unknown as typeof fetch
    const result = await runGatewayCli({ args: [command], environment, fetchImpl })
    expect(result.exitCode).toBe(1)
    expect(result.output).toEqual({ error: { code: 'invalid_gateway_response' } })
  })

  it.each([
    'automation-runtime-manifest',
    'automation-runtime-blockers',
    'automation-remediation-plan',
    'automation-next-input',
    'automation-work-order',
    'auth-smoke-preflight',
  ])('rejects extra arguments for %s before I/O', async (command) => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const result = await runGatewayCli({ args: [command, '--unsafe'], environment, fetchImpl })
    expect(result).toEqual({ exitCode: 1, output: { error: { code: 'invalid_arguments' } } })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
