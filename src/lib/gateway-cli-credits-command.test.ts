import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const apiKey = 'private-credits-cli-key-never-print'
const environment = {
  AI_GATEWAY_API_KEY: apiKey,
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

const safeCredits = {
  currency: 'USD',
  balance_micro_usd: 12_000_000,
  total_credits_micro_usd: 20_000_000,
  total_usage_micro_usd: 8_000_000,
  is_low_balance: false,
  low_balance_alert_micro_usd: 5_000_000,
  auto_top_up_enabled: true,
  auto_top_up_amount_micro_usd: 10_000_000,
  top_up_required_to_threshold_micro_usd: 0,
}

describe('gateway CLI credits command', () => {
  it('fetches credits with private authorization, redirect protection, and a timeout', async () => {
    const fetchImpl = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        expect(String(url)).toBe('http://127.0.0.1:3000/v1/credits')
        expect(init?.method).toBeUndefined()
        expect(init?.headers).toEqual({ authorization: `Bearer ${apiKey}` })
        expect(init?.redirect).toBe('error')
        expect(init?.signal).toBeInstanceOf(AbortSignal)
        expect(init?.signal?.aborted).toBe(false)
        return Response.json({ data: safeCredits })
      },
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['credits'],
      environment,
      fetchImpl,
    })

    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(result).toEqual({ exitCode: 0, output: { data: safeCredits } })
    expect(JSON.stringify(result)).not.toContain(apiKey)
  })

  it('returns only the safe credits projection', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        data: {
          ...safeCredits,
          customer: { id: 'customer-private-value' },
          payment_method: { id: 'payment-method-private-value' },
          card: { last4: '4242' },
          ledger: [{ id: 'ledger-private-value' }],
        },
      }),
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['credits'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({ exitCode: 0, output: { data: safeCredits } })
    expect(JSON.stringify(result)).not.toMatch(
      /customer-private-value|payment-method-private-value|ledger-private-value|4242/,
    )
  })

  it('uses a fixed HTTP failure without reading or reflecting the upstream body', async () => {
    const text = vi.fn(async () => 'upstream-private-body')
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 503, text })) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['credits'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'gateway_response_error', status: 503 } },
    })
    expect(text).not.toHaveBeenCalled()
    expect(JSON.stringify(result)).not.toMatch(/upstream-private-body|private-credits-cli-key/)
  })

  it.each([
    ['invalid JSON', 'not-json'],
    ['invalid credits payload', JSON.stringify({ data: { secret: 'response-private-value' } })],
  ])('uses a fixed invalid-response failure for %s', async (_label, body) => {
    const fetchImpl = vi.fn(async () => new Response(body)) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['credits'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_gateway_response' } },
    })
    expect(JSON.stringify(result)).not.toMatch(/not-json|response-private-value|private-credits-cli-key/)
  })
})
