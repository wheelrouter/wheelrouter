import { inspect } from 'node:util'

import { describe, expect, it, vi } from 'vitest'

import {
  executeProviderChannelDispatchPlan,
  ProviderChannelDispatchControlError,
  type ProviderChannelDispatchHealthResult,
} from '#/lib/provider-channel-dispatch-executor.server'
import type {
  ProviderChannelExecutionAttempt,
  ProviderChannelExecutionPlan,
} from '#/lib/provider-channel-execution-plan.server'

const body = Object.freeze({ messages: [], stream: false })

describe('provider channel dispatch executor', () => {
  it('stops after the first successful attempt and records fixed health', async () => {
    const dispatchAttempt = vi.fn().mockResolvedValue(Response.json({ ok: true }))
    const recordHealth = vi.fn().mockResolvedValue(undefined)

    const response = await executeProviderChannelDispatchPlan({
      body,
      dispatchAttempt,
      model: 'openai/gpt-5',
      plan: executionPlan([attempt('primary'), attempt('secondary')]),
      recordHealth,
    })

    expect(response?.status).toBe(200)
    expect(dispatchAttempt).toHaveBeenCalledTimes(1)
    expect(dispatchAttempt).toHaveBeenCalledWith({
      apiKey: 'secret-primary',
      baseUrl: 'https://primary.example/v1',
      body,
      channelId: 'primary',
      model: 'openai/gpt-5',
      provider: 'openai',
      signal: undefined,
    })
    expect(recordHealth).toHaveBeenCalledWith({
      channelId: 'primary',
      code: 'dispatch_succeeded',
      healthy: true,
    })
  })

  it.each([429, 500, 502, 503])(
    'falls back after safe retryable HTTP status %s',
    async (status) => {
      const dispatchAttempt = vi.fn()
        .mockResolvedValueOnce(Response.json({ error: 'unavailable' }, { status }))
        .mockResolvedValueOnce(Response.json({ ok: true }))
      const health: ProviderChannelDispatchHealthResult[] = []

      const response = await executeProviderChannelDispatchPlan({
        body,
        dispatchAttempt,
        model: 'openai/gpt-5',
        plan: executionPlan([attempt('primary'), attempt('secondary')]),
        recordHealth: async (result) => { health.push(result) },
      })

      expect(response?.status).toBe(200)
      expect(dispatchAttempt.mock.calls.map(([input]) => input.channelId)).toEqual([
        'primary',
        'secondary',
      ])
      expect(health).toEqual([
        { channelId: 'primary', code: 'dispatch_failed', healthy: false },
        { channelId: 'secondary', code: 'dispatch_succeeded', healthy: true },
      ])
    },
  )

  it('honors a one-attempt billing boundary without falling through to another channel', async () => {
    const dispatchAttempt = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: 'unavailable' }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ ok: true }))
    const recordHealth = vi.fn().mockResolvedValue(undefined)

    const response = await executeProviderChannelDispatchPlan({
      body,
      dispatchAttempt,
      maxAttempts: 1,
      model: 'openai/gpt-5',
      plan: executionPlan([attempt('primary'), attempt('secondary')]),
      recordHealth,
    })

    expect(response?.status).toBe(503)
    expect(dispatchAttempt).toHaveBeenCalledTimes(1)
    expect(recordHealth).toHaveBeenCalledTimes(1)
  })

  it('passes the exact failed response beside frozen secret-free authorization metadata', async () => {
    const denied = Response.json({ error: 'unavailable' }, { status: 503 })
    const dispatchAttempt = vi.fn()
      .mockResolvedValueOnce(denied)
      .mockResolvedValueOnce(Response.json({ ok: true }))
    const beforeFallback = vi.fn().mockResolvedValue(false)

    const response = await executeProviderChannelDispatchPlan({
      beforeFallback,
      body,
      dispatchAttempt,
      model: 'openai/gpt-5',
      plan: executionPlan([attempt('primary'), attempt('secondary')]),
      recordHealth: vi.fn().mockResolvedValue(undefined),
    })

    expect(response).toBe(denied)
    expect(dispatchAttempt).toHaveBeenCalledTimes(1)
    const authorization = beforeFallback.mock.calls[0]?.[0]
    expect(beforeFallback).toHaveBeenCalledWith({
      attemptIndex: 0,
      channelId: 'primary',
      provider: 'openai',
      status: 503,
    }, denied)
    expect(Object.isFrozen(authorization)).toBe(true)
    expect(authorization).not.toHaveProperty('apiKey')
    expect(authorization).not.toHaveProperty('baseUrl')
    expect(authorization).not.toHaveProperty('response')
    expect(JSON.stringify(authorization)).not.toContain('secret-primary')
    await expect(response?.json()).resolves.toEqual({ error: 'unavailable' })
  })

  it('authorizes before body discard and discards before the next dispatch', async () => {
    const cancel = vi.fn()
    const failed = new Response(new ReadableStream({ cancel }), { status: 429 })
    const dispatchAttempt = vi.fn()
      .mockResolvedValueOnce(failed)
      .mockImplementationOnce(async () => {
        expect(cancel).toHaveBeenCalledWith('provider_channel_fallback')
        return Response.json({ ok: true })
      })
    const beforeFallback = vi.fn(async (_authorization, response) => {
      expect(response).toBe(failed)
      expect(cancel).not.toHaveBeenCalled()
      expect(response.bodyUsed).toBe(false)
      return true
    })

    const response = await executeProviderChannelDispatchPlan({
      beforeFallback,
      body,
      dispatchAttempt,
      model: 'openai/gpt-5',
      plan: executionPlan([attempt('primary'), attempt('secondary')]),
      recordHealth: vi.fn().mockResolvedValue(undefined),
    })

    expect(response?.status).toBe(200)
    expect(beforeFallback).toHaveBeenCalledOnce()
    expect(dispatchAttempt).toHaveBeenCalledTimes(2)
    expect(cancel).toHaveBeenCalledWith('provider_channel_fallback')
  })

  it.each([
    ['successful', Response.json({ ok: true }), 2],
    ['nonretryable', Response.json({ error: 'bad request' }, { status: 400 }), 2],
    ['final', Response.json({ error: 'unavailable' }, { status: 503 }), 1],
  ])('does not authorize fallback for a %s response', async (_case, first, attemptsCount) => {
    const beforeFallback = vi.fn().mockResolvedValue(true)

    await executeProviderChannelDispatchPlan({
      beforeFallback,
      body,
      dispatchAttempt: vi.fn().mockResolvedValue(first),
      model: 'openai/gpt-5',
      plan: executionPlan(
        attemptsCount === 1
          ? [attempt('primary')]
          : [attempt('primary'), attempt('secondary')],
      ),
      recordHealth: vi.fn().mockResolvedValue(undefined),
    })

    expect(beforeFallback).not.toHaveBeenCalled()
  })

  it('stops on a fallback authorization error without exposing it or discarding the response', async () => {
    const secret = 'authorization failed with sk-secret'
    const failed = Response.json({ error: 'unavailable' }, { status: 503 })
    const dispatchAttempt = vi.fn()
      .mockResolvedValueOnce(failed)
      .mockResolvedValueOnce(Response.json({ ok: true }))

    const response = await executeProviderChannelDispatchPlan({
      beforeFallback: vi.fn().mockRejectedValue(new Error(secret)),
      body,
      dispatchAttempt,
      model: 'openai/gpt-5',
      plan: executionPlan([attempt('primary'), attempt('secondary')]),
      recordHealth: vi.fn().mockResolvedValue(undefined),
    })

    expect(response).toBe(failed)
    expect(dispatchAttempt).toHaveBeenCalledTimes(1)
    expect(await response?.text()).not.toContain(secret)
  })

  it('stops on abort while fallback authorization is pending and preserves the response body', async () => {
    const controller = new AbortController()
    const failed = Response.json({ error: 'unavailable' }, { status: 503 })
    const dispatchAttempt = vi.fn()
      .mockResolvedValueOnce(failed)
      .mockResolvedValueOnce(Response.json({ ok: true }))
    const beforeFallback = vi.fn(() => new Promise<boolean>(() => {}))

    const pending = executeProviderChannelDispatchPlan({
      beforeFallback,
      body,
      dispatchAttempt,
      model: 'openai/gpt-5',
      plan: executionPlan([attempt('primary'), attempt('secondary')]),
      recordHealth: vi.fn().mockResolvedValue(undefined),
      signal: controller.signal,
    })
    await vi.waitFor(() => expect(beforeFallback).toHaveBeenCalledOnce())
    controller.abort('private abort reason')

    const response = await pending
    expect(response).toBe(failed)
    expect(dispatchAttempt).toHaveBeenCalledTimes(1)
    await expect(response?.json()).resolves.toEqual({ error: 'unavailable' })
  })

  it('returns a terminal provider response without trying another channel', async () => {
    const terminal = Response.json({ error: { code: 'invalid_request' } }, { status: 400 })
    const dispatchAttempt = vi.fn().mockResolvedValue(terminal)
    const recordHealth = vi.fn().mockResolvedValue(undefined)

    const response = await executeProviderChannelDispatchPlan({
      body,
      dispatchAttempt,
      model: 'openai/gpt-5',
      plan: executionPlan([attempt('primary'), attempt('secondary')]),
      recordHealth,
    })

    expect(response).toBe(terminal)
    expect(dispatchAttempt).toHaveBeenCalledTimes(1)
    expect(recordHealth).toHaveBeenCalledWith({
      channelId: 'primary',
      code: 'dispatch_failed',
      healthy: false,
    })
  })

  it.each([400, 408, 425, 499])('treats HTTP status %s as terminal', async (status) => {
    const dispatchAttempt = vi.fn().mockResolvedValue(
      Response.json({ error: { code: 'terminal' } }, { status }),
    )

    const response = await executeProviderChannelDispatchPlan({
      body,
      dispatchAttempt,
      model: 'openai/gpt-5',
      plan: executionPlan([attempt('primary'), attempt('secondary')]),
      recordHealth: vi.fn().mockResolvedValue(undefined),
    })

    expect(response?.status).toBe(status)
    expect(dispatchAttempt).toHaveBeenCalledTimes(1)
  })

  it('stops safely when the request is aborted and never leaks the abort reason', async () => {
    const controller = new AbortController()
    const secretReason = 'abort contained sk-secret and https://private.example/v1'
    const dispatchAttempt = vi.fn(async () => {
      controller.abort(secretReason)
      throw new DOMException(secretReason, 'AbortError')
    })
    const recordHealth = vi.fn().mockResolvedValue(undefined)

    const response = await executeProviderChannelDispatchPlan({
      body,
      dispatchAttempt,
      model: 'openai/gpt-5',
      plan: executionPlan([attempt('primary'), attempt('secondary')]),
      recordHealth,
      signal: controller.signal,
    })

    expect(response?.status).toBe(499)
    expect(await response?.text()).not.toContain(secretReason)
    expect(dispatchAttempt).toHaveBeenCalledTimes(1)
    expect(recordHealth).toHaveBeenCalledWith({
      channelId: 'primary',
      code: 'dispatch_failed',
      healthy: false,
    })
  })

  it('returns null without effects when the plan has no attempts', async () => {
    const dispatchAttempt = vi.fn()
    const recordHealth = vi.fn()

    await expect(executeProviderChannelDispatchPlan({
      body,
      dispatchAttempt,
      model: 'openai/gpt-5',
      plan: executionPlan([]),
      recordHealth,
    })).resolves.toBeNull()
    expect(dispatchAttempt).not.toHaveBeenCalled()
    expect(recordHealth).not.toHaveBeenCalled()
  })

  it('turns thrown details into a fixed 502 and keeps secrets out of public views', async () => {
    const secret = 'sk-provider-ultra-secret'
    const baseUrl = 'https://private-provider.example/v1'
    const rawError = `connection failed for ${secret} at ${baseUrl}`
    const dispatchAttempt = vi.fn().mockRejectedValue(new Error(rawError))
    const recordHealth = vi.fn().mockRejectedValue(new Error(`db copied ${rawError}`))

    const response = await executeProviderChannelDispatchPlan({
      body,
      dispatchAttempt,
      model: 'openai/gpt-5',
      plan: executionPlan([attempt('primary', { apiKey: secret, baseUrl })]),
      recordHealth,
    })

    expect(response?.status).toBe(502)
    const publicView = `${await response?.text()} ${inspect(response)}`
    expect(publicView).not.toContain(secret)
    expect(publicView).not.toContain(baseUrl)
    expect(publicView).not.toContain(rawError)
    expect(publicView).toContain('provider_channel_dispatch_failed')
    expect(recordHealth).toHaveBeenCalledWith({
      channelId: 'primary',
      code: 'dispatch_failed',
      healthy: false,
    })
  })

  it('rethrows trusted pre-dispatch control failures before recording health', async () => {
    const original = new Error('billing reservation rejected')
    const recordHealth = vi.fn()

    await expect(executeProviderChannelDispatchPlan({
      body,
      dispatchAttempt: vi.fn().mockRejectedValue(
        new ProviderChannelDispatchControlError(original),
      ),
      model: 'openai/gpt-5',
      plan: executionPlan([attempt('primary')]),
      recordHealth,
    })).rejects.toMatchObject({ originalError: original })
    expect(recordHealth).not.toHaveBeenCalled()
  })
})

function attempt(
  channelId: string,
  patch: Partial<ProviderChannelExecutionAttempt> = {},
): ProviderChannelExecutionAttempt {
  const fields: ProviderChannelExecutionAttempt = {
    apiKey: `secret-${channelId}`,
    baseUrl: `https://${channelId}.example/v1`,
    channelId,
    provider: 'openai',
    ...patch,
  }
  const value = {} as ProviderChannelExecutionAttempt
  for (const [key, field] of Object.entries(fields)) {
    Object.defineProperty(value, key, {
      enumerable: false,
      value: field,
    })
  }
  return Object.freeze(value)
}

function executionPlan(
  attempts: readonly ProviderChannelExecutionAttempt[],
): ProviderChannelExecutionPlan {
  const plan = { diagnostics: [] } as unknown as ProviderChannelExecutionPlan
  Object.defineProperty(plan, 'attempts', {
    enumerable: false,
    value: Object.freeze([...attempts]),
  })
  return Object.freeze(plan)
}
