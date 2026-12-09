import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const environment = {
  AI_GATEWAY_API_KEY: 'private-management-key',
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

describe('gateway CLI billing operations commands', () => {
  it('reports default-off production billing as safe-disabled and not release-ready', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const result = await runGatewayCli({
      args: ['billing-production-preflight'],
      environment: {},
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: {
        blocker_codes: [],
        managed_native_checkout_enabled: false,
        off_session_auto_top_up_enabled: false,
        status: 'safe-disabled',
        stripe_operations_performed: false,
      },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('performs the billing production preflight offline', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const result = await runGatewayCli({
      args: ['billing-production-preflight'],
      environment: {
        BILLING_ENVIRONMENT: 'live',
        MANAGED_NATIVE_CHECKOUT_ENABLED: 'true',
        OFF_SESSION_AUTO_TOP_UP_ENABLED: 'true',
      },
      fetchImpl,
    })
    expect(result.exitCode).toBe(1)
    expect(result.output).toEqual(expect.objectContaining({
      blocker_codes: expect.arrayContaining(['stripe_secret_key_missing']),
      status: 'blocked',
      stripe_operations_performed: false,
    }))
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it.each([
    ['billing-guardrails', 'http://127.0.0.1:3000/api/billing/guardrails?format=json'],
    ['billing-key-remediation-plan', 'http://127.0.0.1:3000/api/billing/key-risk-remediation'],
  ])('wires %s to its GET-only endpoint', async (command, expectedUrl) => {
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe(expectedUrl)
      expect(init).toMatchObject({ method: 'GET', redirect: 'error' })
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer private-management-key')
      return Response.json({})
    }) as unknown as typeof fetch
    const result = await runGatewayCli({ args: [command], environment, fetchImpl })
    expect(result.exitCode).toBe(1)
    expect(result.output).toEqual({ error: { code: 'invalid_gateway_response' } })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it.each(['billing-production-preflight', 'billing-guardrails', 'billing-key-remediation-plan'])(
    'rejects extra arguments for %s before I/O',
    async (command) => {
      const fetchImpl = vi.fn() as unknown as typeof fetch
      const result = await runGatewayCli({ args: [command, '--unsafe'], environment, fetchImpl })
      expect(result).toEqual({ exitCode: 1, output: { error: { code: 'invalid_arguments' } } })
      expect(fetchImpl).not.toHaveBeenCalled()
    },
  )
})
