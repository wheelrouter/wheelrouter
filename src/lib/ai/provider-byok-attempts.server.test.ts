import { describe, expect, it, vi } from 'vitest'

import { executeProviderByokAttempts } from '#/lib/ai/provider-byok-attempts.server'

describe('executeProviderByokAttempts', () => {
  it('tries prioritized credentials, shared capacity, then fallback credentials', async () => {
    const execute = vi
      .fn()
      .mockResolvedValueOnce(Response.json({}, { status: 429 }))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(Response.json({}, { status: 502 }))
      .mockResolvedValueOnce(Response.json({ ok: true }))

    const result = await executeProviderByokAttempts({
      credentials: [
        credential('prioritized_0', false, 0),
        credential('prioritized_1', false, 1),
        credential('fallback_0', true, 0),
      ],
      execute,
    })

    expect(execute.mock.calls.map(([item]) => item?.id ?? 'shared')).toEqual([
      'prioritized_0',
      'prioritized_1',
      'shared',
      'fallback_0',
    ])
    expect(result.credential?.id).toBe('fallback_0')
    expect(result.response.status).toBe(200)
    expect(result.attempts).toEqual([
      {
        byok: true,
        latencyMs: expect.any(Number),
        source: 'prioritized',
        status: 429,
      },
      {
        byok: true,
        latencyMs: expect.any(Number),
        source: 'prioritized',
        status: 503,
      },
      {
        byok: false,
        latencyMs: expect.any(Number),
        source: 'shared',
        status: 502,
      },
      {
        byok: true,
        latencyMs: expect.any(Number),
        source: 'fallback',
        status: 200,
      },
    ])
  })

  it('reports shared capacity when it succeeds before fallback credentials', async () => {
    const execute = vi
      .fn()
      .mockResolvedValueOnce(Response.json({}, { status: 429 }))
      .mockResolvedValueOnce(Response.json({ ok: true }))

    const result = await executeProviderByokAttempts({
      credentials: [
        credential('prioritized_0', false, 0),
        credential('fallback_0', true, 0),
      ],
      execute,
    })

    expect(result.credential).toBeNull()
    expect(result.attempts).toEqual([
      {
        byok: true,
        latencyMs: expect.any(Number),
        source: 'prioritized',
        status: 429,
      },
      {
        byok: false,
        latencyMs: expect.any(Number),
        source: 'shared',
        status: 200,
      },
    ])
    expect(execute).toHaveBeenCalledTimes(2)
  })

  it('awaits durable attempt preparation before each provider dispatch', async () => {
    const order: Array<string> = []
    const beforeAttempt = vi.fn(async ({ attemptIndex, credential }) => {
      order.push(`prepare:${attemptIndex}:${credential?.id ?? 'shared'}`)
    })
    const execute = vi.fn(async (credential) => {
      order.push(`dispatch:${credential?.id ?? 'shared'}`)
      return credential
        ? Response.json({}, { status: 503 })
        : Response.json({ ok: true })
    })

    await executeProviderByokAttempts({
      beforeAttempt,
      credentials: [credential('prioritized_0', false, 0)],
      execute,
    })

    expect(order).toEqual([
      'prepare:0:prioritized_0',
      'dispatch:prioritized_0',
      'prepare:1:shared',
      'dispatch:shared',
    ])
  })

  it('does not continue after cancellation', async () => {
    const controller = new AbortController()
    const execute = vi.fn(async () => {
      controller.abort('client disconnected')
      return Response.json({}, { status: 499 })
    })

    const result = await executeProviderByokAttempts({
      credentials: [
        credential('prioritized_0', false, 0),
        credential('prioritized_1', false, 1),
      ],
      execute,
      signal: controller.signal,
    })

    expect(result.response.status).toBe(499)
    expect(execute).toHaveBeenCalledTimes(1)
  })

  it('keeps bounded provider diagnostics and suppresses 500 provider codes', async () => {
    const response = Response.json(
      { error: { message: 'Internal provider detail' } },
      {
        headers: {
          'retry-after': '12',
          'x-provider-attempts': '3',
          'x-provider-code': 'private_internal_code',
          'x-provider-error-type': 'provider_overloaded',
          'x-request-id': 'req_safe_123',
          'x-service-tier': 'priority',
        },
        status: 500,
      },
    )

    const result = await executeProviderByokAttempts({
      credentials: [],
      execute: vi.fn().mockResolvedValue(response),
    })

    expect(result.attempts).toEqual([
      {
        byok: false,
        errorType: 'provider_overloaded',
        latencyMs: expect.any(Number),
        providerAttempts: 3,
        retryAfterSeconds: 12,
        serviceTier: 'priority',
        source: 'shared',
        status: 500,
        upstreamId: 'req_safe_123',
      },
    ])
    expect(result.attempts[0]).not.toHaveProperty('providerCode')
  })
})

function credential(id: string, isFallback: boolean, sortOrder: number) {
  return {
    apiKey: `provider-key-${id}`,
    id,
    isFallback,
    label: `sk-${id}`,
    sortOrder,
  }
}
