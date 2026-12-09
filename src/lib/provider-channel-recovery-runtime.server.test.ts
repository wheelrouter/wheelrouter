import { describe, expect, it, vi } from 'vitest'

import type { ProviderChannelKeyReferenceMap } from './provider-channel-key-reference-loader.server'
import { runScheduledProviderChannelRecovery } from './provider-channel-recovery-runtime.server'
import { runWithProviderChannelSecretStoreReader } from './provider-channel-secret-store-context.server'
import type { ProviderChannelSecretStoreReader } from './provider-channel-secret-store.server'

function hiddenReferences(): ProviderChannelKeyReferenceMap {
  const references = Object.create(null) as Record<string, string>
  Object.defineProperty(references, 'openai-recovery', {
    enumerable: false,
    value: 'env:RECOVERY_PROVIDER_KEY',
  })
  return Object.freeze(references)
}

describe('scheduled provider channel recovery runtime', () => {
  it('joins bounded storage, exact secret resolution, HTTP probing, and persistence', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }))
    const persistResult = vi.fn(async () => true)
    const loadKeyReferences = vi.fn(async () => hiddenReferences())
    const result = await runScheduledProviderChannelRecovery({
      batchLimit: 1,
      concurrency: 2,
      timeoutMs: 1_000,
    }, {
      environment: { RECOVERY_PROVIDER_KEY: 'managed-provider-secret' },
      fetchImpl,
      loadDueDegradedChannels: async () => [{
        baseUrl: 'https://provider.example/v1',
        failureCount: 3,
        id: 'openai-recovery',
        lastFailureAt: new Date('2026-09-24T00:00:00.000Z'),
        provider: 'openai',
        status: 'degraded',
      }],
      loadKeyReferences,
      now: () => new Date('2026-09-24T00:01:00.000Z'),
      persistResult,
    })

    expect(loadKeyReferences).toHaveBeenCalledWith(['openai-recovery'])
    expect(fetchImpl).toHaveBeenCalledWith(
      new URL('https://provider.example/v1/models'),
      expect.objectContaining({
        headers: expect.objectContaining({
          authorization: 'Bearer managed-provider-secret',
        }),
        method: 'GET',
      }),
    )
    expect(persistResult).toHaveBeenCalledWith({
      channelId: 'openai-recovery',
      code: 'recovery_probe_succeeded',
      healthy: true,
    })
    expect(result).toEqual([
      { channelId: 'openai-recovery', outcome: 'succeeded' },
    ])
  })

  it.each([
    ['a false persistence acknowledgement', vi.fn(async () => false)],
    ['a thrown persistence failure', vi.fn(async () => {
      throw new Error('postgres://private-host/provider-secret')
    })],
  ])('reports recovery as failed after %s', async (_scenario, persistResult) => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }))

    const result = await runScheduledProviderChannelRecovery(recoveryInput(), {
      environment: { RECOVERY_PROVIDER_KEY: 'managed-provider-secret' },
      fetchImpl,
      loadDueDegradedChannels: async () => [degradedChannel()],
      loadKeyReferences: async () => hiddenReferences(),
      now: () => new Date('2026-09-24T00:01:00.000Z'),
      persistResult,
    })

    expect(result).toEqual([
      { channelId: 'openai-recovery', outcome: 'failed' },
    ])
    expect(persistResult).toHaveBeenCalledOnce()
    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(JSON.stringify(result)).not.toMatch(/private-host|provider-secret/)
  })

  it('applies the scheduler batch limit before loading private references', async () => {
    const loadKeyReferences = vi.fn(async () => hiddenReferences())
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }))
    const channel = (id: string) => ({
      baseUrl: 'https://provider.example/v1',
      failureCount: 3,
      id,
      lastFailureAt: new Date('2026-09-24T00:00:00.000Z'),
      provider: 'openai' as const,
      status: 'degraded' as const,
    })

    await runScheduledProviderChannelRecovery({
      batchLimit: 1,
      concurrency: 1,
      timeoutMs: 1_000,
    }, {
      environment: { RECOVERY_PROVIDER_KEY: 'managed-provider-secret' },
      fetchImpl,
      loadDueDegradedChannels: async () => [channel('openai-recovery'), channel('not-loaded')],
      loadKeyReferences,
      now: () => new Date('2026-09-24T00:01:00.000Z'),
      persistResult: async () => true,
    })

    expect(loadKeyReferences).toHaveBeenCalledWith(['openai-recovery'])
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('resolves secret-store references only through an injected reader', async () => {
    const references = Object.create(null) as Record<string, string>
    Object.defineProperty(references, 'openai-recovery', {
      enumerable: false,
      value: 'secret/providers/openai/recovery',
    })
    const readSecret = vi.fn<ProviderChannelSecretStoreReader>(
      async () => 'stored-provider-secret',
    )
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }))

    const result = await runScheduledProviderChannelRecovery({
      batchLimit: 1,
      concurrency: 1,
      timeoutMs: 1_000,
    }, {
      environment: {},
      fetchImpl,
      loadDueDegradedChannels: async () => [{
        baseUrl: 'https://provider.example/v1',
        failureCount: 3,
        id: 'openai-recovery',
        lastFailureAt: new Date('2026-09-24T00:00:00.000Z'),
        provider: 'openai',
        status: 'degraded',
      }],
      loadKeyReferences: async () => references,
      now: () => new Date('2026-09-24T00:01:00.000Z'),
      persistResult: async () => true,
      readSecret,
    })

    expect(readSecret.mock.calls[0]![0].path).toBe('providers/openai/recovery')
    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(result).toEqual([
      { channelId: 'openai-recovery', outcome: 'succeeded' },
    ])
  })

  it('uses the request-scoped reader when no reader is injected', async () => {
    const references = secretStoreReferences()
    const contextualReader = vi.fn<ProviderChannelSecretStoreReader>(
      async () => 'context-provider-secret',
    )
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }))

    const result = await runWithProviderChannelSecretStoreReader(
      contextualReader,
      () => runScheduledProviderChannelRecovery(recoveryInput(), {
        environment: {},
        fetchImpl,
        loadDueDegradedChannels: async () => [degradedChannel()],
        loadKeyReferences: async () => references,
        persistResult: async () => true,
      }),
    )

    expect(contextualReader.mock.calls[0]![0].path).toBe('providers/openai/recovery')
    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(result).toEqual([
      { channelId: 'openai-recovery', outcome: 'succeeded' },
    ])
  })

  it('prefers an explicitly injected reader over the request context', async () => {
    const contextualReader = vi.fn<ProviderChannelSecretStoreReader>()
    const explicitReader = vi.fn<ProviderChannelSecretStoreReader>(
      async () => 'explicit-provider-secret',
    )
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }))

    await runWithProviderChannelSecretStoreReader(contextualReader, () =>
      runScheduledProviderChannelRecovery(recoveryInput(), {
        environment: {},
        fetchImpl,
        loadDueDegradedChannels: async () => [degradedChannel()],
        loadKeyReferences: async () => secretStoreReferences(),
        persistResult: async () => true,
        readSecret: explicitReader,
      }))

    expect(explicitReader).toHaveBeenCalledOnce()
    expect(contextualReader).not.toHaveBeenCalled()
    expect(fetchImpl).toHaveBeenCalledWith(
      new URL('https://provider.example/v1/models'),
      expect.objectContaining({
        headers: expect.objectContaining({
          authorization: 'Bearer explicit-provider-secret',
        }),
      }),
    )
  })
})

function recoveryInput() {
  return { batchLimit: 1, concurrency: 1, timeoutMs: 1_000 }
}

function degradedChannel() {
  return {
    baseUrl: 'https://provider.example/v1',
    failureCount: 3,
    id: 'openai-recovery',
    lastFailureAt: new Date('2026-09-24T00:00:00.000Z'),
    provider: 'openai' as const,
    status: 'degraded' as const,
  }
}

function secretStoreReferences(): ProviderChannelKeyReferenceMap {
  const references = Object.create(null) as Record<string, string>
  Object.defineProperty(references, 'openai-recovery', {
    enumerable: false,
    value: 'secret/providers/openai/recovery',
  })
  return Object.freeze(references)
}
