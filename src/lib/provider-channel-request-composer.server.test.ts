import { inspect } from 'node:util'

import { describe, expect, it, vi } from 'vitest'

import { executeProviderChannelDispatchPlan } from '#/lib/provider-channel-dispatch-executor.server'
import { ProviderChannelDispatchControlError } from '#/lib/provider-channel-dispatch-executor.server'
import type {
  ProviderChannelExecutionAttempt,
  ProviderChannelExecutionPlan,
} from '#/lib/provider-channel-execution-plan.server'
import {
  createProviderChannelRequestComposer,
  type ProviderChannelRequestComposerDependencies,
} from '#/lib/provider-channel-request-composer.server'
import { runWithProviderChannelSecretStoreReader } from '#/lib/provider-channel-secret-store-context.server'
import type { ProviderChannelSecretStoreReader } from '#/lib/provider-channel-secret-store.server'

const required = { json: false, stream: true, tools: false }
const request = {
  body: Object.freeze({ messages: [], stream: true }),
  environment: Object.freeze({ PRIVATE_KEY: 'secret-value' }),
  model: 'openai/gpt-5',
  requestSeed: 'request-1',
  required,
}

describe('provider channel request composer', () => {
  it('passes request-scoped selection through private loading, planning, and dispatch', async () => {
    const selected = [{ id: 'openai-primary' }]
    const references = hiddenReferences({ 'openai-primary': 'env:PRIVATE_KEY' })
    const plan = executionPlan([attempt('openai-primary')])
    const response = Response.json({ ok: true })
    const selectChannels = vi.fn().mockResolvedValue(selected)
    const loadKeyReferences = vi.fn().mockResolvedValue(references)
    const buildExecutionPlan = vi.fn().mockResolvedValue(plan)
    const executeDispatchPlan = vi.fn().mockResolvedValue(response)
    const dispatchAttempt = vi.fn()
    const loadEnvironment = vi.fn()
    const recordHealth = vi.fn()
    const compose = createProviderChannelRequestComposer({
      buildExecutionPlan,
      dispatchAttempt,
      executeDispatchPlan,
      loadEnvironment,
      loadKeyReferences,
      recordHealth,
      selectChannels: selectChannels as ProviderChannelRequestComposerDependencies['selectChannels'],
    })

    await expect(compose(request)).resolves.toBe(response)
    expect(selectChannels).toHaveBeenCalledWith({
      allowedProviders: undefined,
      model: 'openai/gpt-5',
      now: undefined,
      providerOrder: undefined,
      requestSeed: 'request-1',
      required,
      routingGroup: undefined,
    })
    expect(loadKeyReferences).toHaveBeenCalledWith(['openai-primary'])
    expect(buildExecutionPlan).toHaveBeenCalledWith({
      allowedProviders: undefined,
      environment: request.environment,
      keyReferencesByChannelId: references,
      model: 'openai/gpt-5',
      now: undefined,
      providerOrder: undefined,
      requestSeed: 'request-1',
      required,
      routingGroup: undefined,
    })
    expect(loadEnvironment).not.toHaveBeenCalled()
    expect(executeDispatchPlan).toHaveBeenCalledWith({
      body: request.body,
      dispatchAttempt,
      maxAttempts: undefined,
      model: 'openai/gpt-5',
      plan,
      recordHealth,
      signal: undefined,
    })
  })

  it('loads only the selected private environment when none is injected', async () => {
    const references = hiddenReferences({ 'openai-primary': 'env:PRIVATE_KEY' })
    const environment = Object.freeze({ PRIVATE_KEY: 'secret-value' })
    const loadEnvironment = vi.fn().mockReturnValue(environment)
    const buildExecutionPlan = vi.fn().mockResolvedValue(executionPlan([]))
    const compose = createProviderChannelRequestComposer({
      buildExecutionPlan,
      loadEnvironment,
      loadKeyReferences: vi.fn().mockResolvedValue(references),
      selectChannels: vi.fn().mockResolvedValue([{ id: 'openai-primary' }]) as ProviderChannelRequestComposerDependencies['selectChannels'],
    })

    await compose({ ...request, environment: undefined })

    expect(loadEnvironment).toHaveBeenCalledWith(references)
    expect(buildExecutionPlan).toHaveBeenCalledWith(
      expect.objectContaining({ environment }),
    )
  })

  it('uses the request-scoped secret reader when no reader is injected', async () => {
    const contextualReader = vi.fn<ProviderChannelSecretStoreReader>()
    const buildExecutionPlan = vi.fn().mockResolvedValue(executionPlan([]))
    const compose = createProviderChannelRequestComposer({
      buildExecutionPlan,
      loadKeyReferences: vi.fn().mockResolvedValue(hiddenReferences({})),
      selectChannels: vi.fn().mockResolvedValue([]) as ProviderChannelRequestComposerDependencies['selectChannels'],
    })

    await runWithProviderChannelSecretStoreReader(contextualReader, () =>
      compose(request))

    expect(buildExecutionPlan).toHaveBeenCalledWith(
      expect.objectContaining({ secretStoreReader: contextualReader }),
    )
  })

  it('prefers an explicitly injected reader over the request context', async () => {
    const contextualReader = vi.fn<ProviderChannelSecretStoreReader>()
    const explicitReader = vi.fn<ProviderChannelSecretStoreReader>()
    const buildExecutionPlan = vi.fn().mockResolvedValue(executionPlan([]))
    const compose = createProviderChannelRequestComposer({
      buildExecutionPlan,
      loadKeyReferences: vi.fn().mockResolvedValue(hiddenReferences({})),
      readSecret: explicitReader,
      selectChannels: vi.fn().mockResolvedValue([]) as ProviderChannelRequestComposerDependencies['selectChannels'],
    })

    await runWithProviderChannelSecretStoreReader(contextualReader, () =>
      compose(request))

    expect(buildExecutionPlan).toHaveBeenCalledWith(
      expect.objectContaining({ secretStoreReader: explicitReader }),
    )
  })

  it('passes an explicit attempt bound to the dispatch executor', async () => {
    const executeDispatchPlan = vi.fn().mockResolvedValue(Response.json({ ok: true }))
    const beforeFallback = vi.fn().mockResolvedValue(false)
    const compose = createProviderChannelRequestComposer({
      buildExecutionPlan: vi.fn().mockResolvedValue(executionPlan([attempt('openai-primary')])),
      executeDispatchPlan,
      loadKeyReferences: vi.fn().mockResolvedValue(hiddenReferences({})),
      selectChannels: vi.fn().mockResolvedValue([{ id: 'openai-primary' }]) as ProviderChannelRequestComposerDependencies['selectChannels'],
    })

    await compose({ ...request, beforeFallback, maxAttempts: 1 })

    expect(executeDispatchPlan).toHaveBeenCalledWith(
      expect.objectContaining({ beforeFallback, maxAttempts: 1 }),
    )
  })

  it('preserves the null fallback for an empty execution plan', async () => {
    const dispatchAttempt = vi.fn()
    const compose = createProviderChannelRequestComposer({
      buildExecutionPlan: vi.fn().mockResolvedValue(executionPlan([])),
      dispatchAttempt,
      executeDispatchPlan: executeProviderChannelDispatchPlan,
      loadKeyReferences: vi.fn().mockResolvedValue(hiddenReferences({})),
      selectChannels: vi.fn().mockResolvedValue([]) as ProviderChannelRequestComposerDependencies['selectChannels'],
    })

    await expect(compose(request)).resolves.toBeNull()
    expect(dispatchAttempt).not.toHaveBeenCalled()
  })

  it('fails closed instead of falling back when a selected channel has no credential', async () => {
    const executeDispatchPlan = vi.fn()
    const compose = createProviderChannelRequestComposer({
      buildExecutionPlan: vi.fn().mockResolvedValue(executionPlan([])),
      executeDispatchPlan,
      loadKeyReferences: vi.fn().mockResolvedValue(hiddenReferences({})),
      selectChannels: vi.fn().mockResolvedValue([{ id: 'openai-primary' }]) as ProviderChannelRequestComposerDependencies['selectChannels'],
    })

    const response = await compose(request)

    expect(response?.status).toBe(503)
    expect(await response?.json()).toMatchObject({
      error: { code: 'provider_channel_configuration_unavailable' },
    })
    expect(executeDispatchPlan).not.toHaveBeenCalled()
  })

  it('turns private loader failures into a fixed safe configuration error', async () => {
    const leaked = 'env:PRIVATE_KEY secret-value https://private.example/v1'
    const buildExecutionPlan = vi.fn()
    const executeDispatchPlan = vi.fn()
    const compose = createProviderChannelRequestComposer({
      buildExecutionPlan,
      executeDispatchPlan,
      loadKeyReferences: vi.fn().mockRejectedValue(new Error(leaked)),
      selectChannels: vi.fn().mockResolvedValue([{ id: 'openai-primary' }]) as ProviderChannelRequestComposerDependencies['selectChannels'],
    })

    const response = await compose(request)

    expect(response?.status).toBe(503)
    const publicView = `${await response?.text()} ${inspect(response)}`
    expect(publicView).toContain('provider_channel_configuration_unavailable')
    expect(publicView).not.toContain(leaked)
    expect(publicView).not.toContain('PRIVATE_KEY')
    expect(publicView).not.toContain('secret-value')
    expect(publicView).not.toContain('private.example')
    expect(buildExecutionPlan).not.toHaveBeenCalled()
    expect(executeDispatchPlan).not.toHaveBeenCalled()
  })

  it('uses a non-network default dispatch and returns only a fixed safe failure', async () => {
    const secret = 'secret-provider-key'
    const baseUrl = 'https://private-provider.example/v1'
    const compose = createProviderChannelRequestComposer({
      buildExecutionPlan: vi.fn().mockResolvedValue(executionPlan([
        attempt('openai-primary', { apiKey: secret, baseUrl }),
      ])),
      executeDispatchPlan: executeProviderChannelDispatchPlan,
      loadKeyReferences: vi.fn().mockResolvedValue(hiddenReferences({
        'openai-primary': 'env:PRIVATE_KEY',
      })),
      selectChannels: vi.fn().mockResolvedValue([{ id: 'openai-primary' }]) as ProviderChannelRequestComposerDependencies['selectChannels'],
    })

    const response = await compose(request)

    expect(response?.status).toBe(502)
    const publicView = `${await response?.text()} ${inspect(response)}`
    expect(publicView).toContain('provider_channel_dispatch_failed')
    expect(publicView).not.toContain(secret)
    expect(publicView).not.toContain(baseUrl)
    expect(publicView).not.toContain('env:PRIVATE_KEY')
  })

  it('turns dispatch executor failures into a fixed safe response', async () => {
    const leaked = 'env:PRIVATE_KEY secret-value https://private.example/v1'
    const compose = createProviderChannelRequestComposer({
      buildExecutionPlan: vi.fn().mockResolvedValue(executionPlan([attempt('openai-primary')])),
      executeDispatchPlan: vi.fn().mockRejectedValue(new Error(leaked)),
      loadKeyReferences: vi.fn().mockResolvedValue(hiddenReferences({
        'openai-primary': 'env:PRIVATE_KEY',
      })),
      selectChannels: vi.fn().mockResolvedValue([{ id: 'openai-primary' }]) as ProviderChannelRequestComposerDependencies['selectChannels'],
    })

    const response = await compose(request)

    expect(response?.status).toBe(502)
    const publicView = `${await response?.text()} ${inspect(response)}`
    expect(publicView).toContain('provider_channel_dispatch_failed')
    expect(publicView).not.toContain(leaked)
    expect(publicView).not.toContain('PRIVATE_KEY')
    expect(publicView).not.toContain('secret-value')
    expect(publicView).not.toContain('private.example')
  })

  it('preserves trusted pre-dispatch control failures for the API boundary', async () => {
    const original = new Error('billing reservation rejected')
    const compose = createProviderChannelRequestComposer({
      buildExecutionPlan: vi.fn().mockResolvedValue(executionPlan([attempt('openai-primary')])),
      executeDispatchPlan: vi.fn().mockRejectedValue(
        new ProviderChannelDispatchControlError(original),
      ),
      loadKeyReferences: vi.fn().mockResolvedValue(hiddenReferences({})),
      selectChannels: vi.fn().mockResolvedValue([{ id: 'openai-primary' }]) as ProviderChannelRequestComposerDependencies['selectChannels'],
    })

    await expect(compose(request)).rejects.toMatchObject({ originalError: original })
  })
})

function hiddenReferences(
  values: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  const references = Object.create(null) as Record<string, string>
  for (const [channelId, reference] of Object.entries(values)) {
    Object.defineProperty(references, channelId, { value: reference })
  }
  return Object.freeze(references)
}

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
    Object.defineProperty(value, key, { value: field })
  }
  return Object.freeze(value)
}

function executionPlan(
  attempts: readonly ProviderChannelExecutionAttempt[],
): ProviderChannelExecutionPlan {
  const plan = { diagnostics: [] } as unknown as ProviderChannelExecutionPlan
  Object.defineProperty(plan, 'attempts', {
    value: Object.freeze([...attempts]),
  })
  return Object.freeze(plan)
}
