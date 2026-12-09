import { describe, expect, it, vi } from 'vitest'

import type { ProviderChannelKeyReferenceMap } from './provider-channel-key-reference-loader.server'
import { runProviderChannelRecoveryCycle } from './provider-channel-recovery-composer.server'
import type { ProviderChannelRecoveryProbeHealthResult } from './provider-channel-recovery-probe.server'
import { resolveProviderChannelSecretReference } from './provider-channel-secret-reference.server'

const now = new Date('2026-09-24T00:01:00.000Z')
const clock = {
  clearTimeout: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  now: () => now,
  setTimeout: (callback: () => void, delayMs: number) => setTimeout(callback, delayMs),
}

function channels() {
  return [{
    baseUrl: 'https://api.openai.com/v1',
    failureCount: 3,
    id: 'channel-primary',
    lastFailureAt: new Date('2026-09-24T00:00:00.000Z'),
    provider: 'openai',
    status: 'degraded' as const,
  }]
}

function privateReferences(
  id = 'channel-primary',
  reference = 'env:PRIVATE_PROVIDER_KEY',
): ProviderChannelKeyReferenceMap {
  const references = Object.create(null) as Record<string, string>
  Object.defineProperty(references, id, {
    enumerable: false,
    value: reference,
  })
  return Object.freeze(references)
}

describe('provider channel recovery composer', () => {
  it('prevalidates invalid channel identities in source order before loading references', async () => {
    const loadKeyReferences = vi.fn(async () => privateReferences())
    const resolveSecretReference = vi.fn(() => {
      throw new Error('must not resolve an invalid channel')
    })
    const probe = vi.fn(async () => true)
    const recordHealth = vi.fn(async () => undefined)

    const summaries = await runProviderChannelRecoveryCycle({
      clock,
      loadDueDegradedChannels: async () => [
        { ...channels()[0], id: 'invalid channel id' },
        { ...channels()[0], id: 'channel-invalid-provider', provider: 'openrouter' },
        {
          ...channels()[0],
          baseUrl: 'https://provider.example/v1?credential=private',
          id: 'channel-invalid-base-url',
        },
      ],
      loadKeyReferences,
      probe,
      recordHealth,
      resolveSecretReference,
    })

    expect(summaries).toEqual([
      { channelId: null, outcome: 'skipped_invalid' },
      { channelId: 'channel-invalid-provider', outcome: 'skipped_invalid' },
      { channelId: 'channel-invalid-base-url', outcome: 'skipped_invalid' },
    ])
    expect(loadKeyReferences).not.toHaveBeenCalled()
    expect(resolveSecretReference).not.toHaveBeenCalled()
    expect(probe).not.toHaveBeenCalled()
    expect(recordHealth).not.toHaveBeenCalled()
  })

  it('loads due channels and private references before running the existing coordinator', async () => {
    const loadDueDegradedChannels = vi.fn(async () => channels())
    const loadKeyReferences = vi.fn(async () => privateReferences())
    const resolveSecretReference = vi.fn((reference: string) =>
      resolveProviderChannelSecretReference(reference, {
        PRIVATE_PROVIDER_KEY: 'provider-credential',
      }))
    const probe = vi.fn(async () => true)
    const recordHealth = vi.fn(async (
      _result: ProviderChannelRecoveryProbeHealthResult,
    ) => undefined)

    const summaries = await runProviderChannelRecoveryCycle({
      clock,
      loadDueDegradedChannels,
      loadKeyReferences,
      probe,
      recordHealth,
      resolveSecretReference,
    })

    expect(loadKeyReferences).toHaveBeenCalledWith(['channel-primary'])
    expect(resolveSecretReference).toHaveBeenCalledWith('env:PRIVATE_PROVIDER_KEY')
    expect(probe).toHaveBeenCalledWith({
      baseUrl: 'https://api.openai.com/v1',
      channelId: 'channel-primary',
      credential: 'provider-credential',
      provider: 'openai',
      signal: expect.any(AbortSignal),
    })
    expect(recordHealth).toHaveBeenCalledWith({
      channelId: 'channel-primary',
      code: 'recovery_probe_succeeded',
      healthy: true,
    })
    expect(Object.isFrozen(recordHealth.mock.calls[0][0])).toBe(true)
    expect(summaries).toEqual([
      { channelId: 'channel-primary', outcome: 'succeeded' },
    ])
    expect(Object.isFrozen(summaries)).toBe(true)
    expect(Object.isFrozen(summaries[0])).toBe(true)
    expect(JSON.stringify(summaries)).not.toContain('PRIVATE_PROVIDER_KEY')
    expect(JSON.stringify(summaries)).not.toContain('provider-credential')
  })

  it('preserves injected secret-store reference resolution and probing', async () => {
    const loadKeyReferences = vi.fn(async () =>
      privateReferences('channel-primary', 'secret/providers/openai/recovery'))
    const resolveSecretReference = vi.fn((reference: string) => {
      expect(reference).toBe('secret/providers/openai/recovery')
      const resolution = {
        configured: true as const,
        source: 'secret-store' as const,
      } as {
        configured: true
        source: 'secret-store'
        value: string
      }
      Object.defineProperty(resolution, 'value', {
        enumerable: false,
        value: 'stored-provider-credential',
      })
      return Object.freeze(resolution)
    })
    const probe = vi.fn(async () => true)

    const summaries = await runProviderChannelRecoveryCycle({
      clock,
      loadDueDegradedChannels: async () => channels(),
      loadKeyReferences,
      probe,
      recordHealth: vi.fn(async () => undefined),
      resolveSecretReference,
    })

    expect(loadKeyReferences).toHaveBeenCalledWith(['channel-primary'])
    expect(resolveSecretReference).toHaveBeenCalledWith(
      'secret/providers/openai/recovery',
    )
    expect(probe).toHaveBeenCalledWith(expect.objectContaining({
      channelId: 'channel-primary',
      credential: 'stored-provider-credential',
      provider: 'openai',
    }))
    expect(summaries).toEqual([
      { channelId: 'channel-primary', outcome: 'succeeded' },
    ])
    expect(JSON.stringify(summaries)).not.toContain('stored-provider-credential')
  })

  it('preserves ordered duplicate summaries while resolving an env credential only once', async () => {
    const duplicate = { ...channels()[0] }
    const loadKeyReferences = vi.fn(async (ids: readonly string[]) => {
      expect(ids).toEqual(['channel-primary'])
      return privateReferences()
    })
    const resolveSecretReference = vi.fn((reference: string) =>
      resolveProviderChannelSecretReference(reference, {
        PRIVATE_PROVIDER_KEY: 'provider-credential',
      }))
    const probe = vi.fn(async () => true)
    const recordHealth = vi.fn(async () => undefined)

    const summaries = await runProviderChannelRecoveryCycle({
      clock,
      loadDueDegradedChannels: async () => [duplicate, { ...duplicate }],
      loadKeyReferences,
      probe,
      recordHealth,
      resolveSecretReference,
    })

    expect(summaries).toEqual([
      { channelId: 'channel-primary', outcome: 'succeeded' },
      { channelId: 'channel-primary', outcome: 'skipped_duplicate' },
    ])
    expect(loadKeyReferences).toHaveBeenCalledTimes(1)
    expect(resolveSecretReference).toHaveBeenCalledTimes(1)
    expect(resolveSecretReference).toHaveBeenCalledWith('env:PRIVATE_PROVIDER_KEY')
    expect(probe).toHaveBeenCalledTimes(1)
    expect(probe).toHaveBeenCalledWith(expect.objectContaining({
      channelId: 'channel-primary',
      credential: 'provider-credential',
    }))
    expect(recordHealth).toHaveBeenCalledTimes(1)
  })

  it('keeps invalid-before-duplicate ordering and resolves a secret-store credential only for the first valid channel', async () => {
    const valid = { ...channels()[0] }
    const loadKeyReferences = vi.fn(async (ids: readonly string[]) => {
      expect(ids).toEqual(['channel-primary'])
      return privateReferences(
        'channel-primary',
        'secret/providers/openai/recovery',
      )
    })
    const resolveSecretReference = vi.fn((reference: string) => {
      expect(reference).toBe('secret/providers/openai/recovery')
      const resolution = {
        configured: true as const,
        source: 'secret-store' as const,
      } as {
        configured: true
        source: 'secret-store'
        value: string
      }
      Object.defineProperty(resolution, 'value', {
        enumerable: false,
        value: 'stored-provider-credential',
      })
      return Object.freeze(resolution)
    })
    const probe = vi.fn(async () => true)
    const recordHealth = vi.fn(async () => undefined)

    const summaries = await runProviderChannelRecoveryCycle({
      clock,
      loadDueDegradedChannels: async () => [
        { ...valid, id: 'invalid channel id' },
        valid,
        { ...valid },
      ],
      loadKeyReferences,
      probe,
      recordHealth,
      resolveSecretReference,
    })

    expect(summaries).toEqual([
      { channelId: null, outcome: 'skipped_invalid' },
      { channelId: 'channel-primary', outcome: 'succeeded' },
      { channelId: 'channel-primary', outcome: 'skipped_duplicate' },
    ])
    expect(loadKeyReferences).toHaveBeenCalledTimes(1)
    expect(resolveSecretReference).toHaveBeenCalledTimes(1)
    expect(probe).toHaveBeenCalledTimes(1)
    expect(probe).toHaveBeenCalledWith(expect.objectContaining({
      channelId: 'channel-primary',
      credential: 'stored-provider-credential',
    }))
    expect(recordHealth).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(summaries)).not.toContain('stored-provider-credential')
  })

  it('preclassifies a unique cooling channel without loading or resolving its secret', async () => {
    const loadKeyReferences = vi.fn(async () => privateReferences())
    const resolveSecretReference = vi.fn(() => {
      throw new Error('must not resolve a cooling channel')
    })
    const probe = vi.fn(async () => true)
    const recordHealth = vi.fn(async () => undefined)
    const nowSpy = vi.fn(() => now)

    const summaries = await runProviderChannelRecoveryCycle({
      clock: { ...clock, now: nowSpy },
      loadDueDegradedChannels: async () => [{
        ...channels()[0],
        lastFailureAt: new Date('2026-09-24T00:00:50.000Z'),
      }],
      loadKeyReferences,
      probe,
      recordHealth,
      resolveSecretReference,
    })

    expect(summaries).toEqual([
      { channelId: 'channel-primary', outcome: 'skipped_cooling' },
    ])
    expect(nowSpy).toHaveBeenCalledTimes(1)
    expect(loadKeyReferences).not.toHaveBeenCalled()
    expect(resolveSecretReference).not.toHaveBeenCalled()
    expect(probe).not.toHaveBeenCalled()
    expect(recordHealth).not.toHaveBeenCalled()
  })

  it('preserves invalid, duplicate, cooling, and due order while resolving only due env and secret-store references', async () => {
    const cooling = {
      ...channels()[0],
      id: 'channel-cooling',
      lastFailureAt: new Date('2026-09-24T00:00:50.000Z'),
    }
    const dueEnv = { ...channels()[0], id: 'channel-due-env' }
    const dueSecret = { ...channels()[0], id: 'channel-due-secret' }
    const references = Object.create(null) as Record<string, string>
    Object.defineProperties(references, {
      'channel-due-env': {
        enumerable: false,
        value: 'env:PRIVATE_PROVIDER_KEY',
      },
      'channel-due-secret': {
        enumerable: false,
        value: 'secret/providers/openai/recovery',
      },
    })
    const loadKeyReferences = vi.fn(async () => Object.freeze(references))
    const resolveSecretReference = vi.fn((reference: string) => {
      const value = reference === 'env:PRIVATE_PROVIDER_KEY'
        ? 'env-provider-credential'
        : 'stored-provider-credential'
      const resolution = {
        configured: true as const,
        source: reference.startsWith('env:')
          ? 'env' as const
          : 'secret-store' as const,
      } as {
        configured: true
        source: 'env' | 'secret-store'
        value: string
      }
      Object.defineProperty(resolution, 'value', {
        enumerable: false,
        value,
      })
      return Object.freeze(resolution)
    })
    const probe = vi.fn(async () => true)
    const recordHealth = vi.fn(async () => undefined)
    const nowSpy = vi.fn(() => now)

    const summaries = await runProviderChannelRecoveryCycle({
      clock: { ...clock, now: nowSpy },
      loadDueDegradedChannels: async () => [
        { ...channels()[0], id: 'invalid channel id' },
        cooling,
        { ...cooling },
        dueEnv,
        dueSecret,
      ],
      loadKeyReferences,
      probe,
      recordHealth,
      resolveSecretReference,
    })

    expect(summaries).toEqual([
      { channelId: null, outcome: 'skipped_invalid' },
      { channelId: 'channel-cooling', outcome: 'skipped_cooling' },
      { channelId: 'channel-cooling', outcome: 'skipped_duplicate' },
      { channelId: 'channel-due-env', outcome: 'succeeded' },
      { channelId: 'channel-due-secret', outcome: 'succeeded' },
    ])
    expect(nowSpy).toHaveBeenCalledTimes(1)
    expect(loadKeyReferences).toHaveBeenCalledTimes(1)
    expect(loadKeyReferences).toHaveBeenCalledWith([
      'channel-due-env',
      'channel-due-secret',
    ])
    expect(resolveSecretReference.mock.calls).toEqual([
      ['env:PRIVATE_PROVIDER_KEY'],
      ['secret/providers/openai/recovery'],
    ])
    expect(probe).toHaveBeenCalledTimes(2)
    expect(recordHealth).toHaveBeenCalledTimes(2)
  })

  it('fails closed before secret work when the recovery clock throws', async () => {
    const loadKeyReferences = vi.fn(async () => privateReferences())
    const resolveSecretReference = vi.fn(() => {
      throw new Error('must not resolve after a clock failure')
    })
    const probe = vi.fn(async () => true)
    const recordHealth = vi.fn(async () => undefined)
    const nowSpy = vi.fn(() => {
      throw new Error('private clock failure')
    })

    const summaries = await runProviderChannelRecoveryCycle({
      clock: { ...clock, now: nowSpy },
      loadDueDegradedChannels: async () => channels(),
      loadKeyReferences,
      probe,
      recordHealth,
      resolveSecretReference,
    })

    expect(summaries).toEqual([])
    expect(nowSpy).toHaveBeenCalledTimes(1)
    expect(loadKeyReferences).not.toHaveBeenCalled()
    expect(resolveSecretReference).not.toHaveBeenCalled()
    expect(probe).not.toHaveBeenCalled()
    expect(recordHealth).not.toHaveBeenCalled()
  })

  it('classifies ordered sources as invalid before secret work when the clock returns an invalid date', async () => {
    const loadKeyReferences = vi.fn(async () => privateReferences())
    const resolveSecretReference = vi.fn(() => {
      throw new Error('must not resolve with an invalid clock')
    })
    const probe = vi.fn(async () => true)
    const recordHealth = vi.fn(async () => undefined)
    const nowSpy = vi.fn(() => new Date(Number.NaN))

    const summaries = await runProviderChannelRecoveryCycle({
      clock: { ...clock, now: nowSpy },
      loadDueDegradedChannels: async () => [
        { ...channels()[0], id: 'channel-first' },
        { ...channels()[0], id: 'channel-second' },
      ],
      loadKeyReferences,
      probe,
      recordHealth,
      resolveSecretReference,
    })

    expect(summaries).toEqual([
      { channelId: 'channel-first', outcome: 'skipped_invalid' },
      { channelId: 'channel-second', outcome: 'skipped_invalid' },
    ])
    expect(nowSpy).toHaveBeenCalledTimes(1)
    expect(loadKeyReferences).not.toHaveBeenCalled()
    expect(resolveSecretReference).not.toHaveBeenCalled()
    expect(probe).not.toHaveBeenCalled()
    expect(recordHealth).not.toHaveBeenCalled()
  })

  it('fails closed when candidate loading fails without exposing the storage error', async () => {
    const sensitiveError = 'postgres://user:password@private.internal/gateway'
    const loadKeyReferences = vi.fn(async () => privateReferences())
    const probe = vi.fn(async () => true)
    const recordHealth = vi.fn(async () => undefined)
    const resolveSecretReference = vi.fn(() => {
      throw new Error('must not run')
    })
    const recovery = runProviderChannelRecoveryCycle({
      clock,
      loadDueDegradedChannels: async () => { throw new Error(sensitiveError) },
      loadKeyReferences,
      probe,
      recordHealth,
      resolveSecretReference,
    })

    await expect(recovery).rejects.toThrow(
      'Provider channel recovery source load failed',
    )
    await expect(recovery).rejects.not.toThrow(sensitiveError)
    expect(loadKeyReferences).not.toHaveBeenCalled()
    expect(resolveSecretReference).not.toHaveBeenCalled()
    expect(probe).not.toHaveBeenCalled()
    expect(recordHealth).not.toHaveBeenCalled()
  })

  it('classifies reference-loader and resolver failures as missing secrets', async () => {
    const resolveSecretReference = vi.fn(() => {
      throw new Error('vault://private/path?token=raw')
    })
    const first = await runProviderChannelRecoveryCycle({
      clock,
      loadDueDegradedChannels: async () => channels(),
      loadKeyReferences: async () => privateReferences(),
      probe: vi.fn(async () => true),
      recordHealth: vi.fn(async () => undefined),
      resolveSecretReference,
    })
    const probe = vi.fn(async () => true)
    const second = await runProviderChannelRecoveryCycle({
      clock,
      loadDueDegradedChannels: async () => channels(),
      loadKeyReferences: async () => {
        throw new Error('env:PRIVATE_PROVIDER_KEY at db.internal')
      },
      probe,
      recordHealth: vi.fn(async () => undefined),
      resolveSecretReference: vi.fn(() => {
        throw new Error('must not run')
      }),
    })

    expect(first).toEqual([
      { channelId: 'channel-primary', outcome: 'skipped_missing_secret' },
    ])
    expect(second).toEqual(first)
    expect(probe).not.toHaveBeenCalled()
    expect(JSON.stringify({ first, second })).not.toContain('PRIVATE_PROVIDER_KEY')
    expect(JSON.stringify({ first, second })).not.toContain('db.internal')
  })

  it('rejects enumerable or inherited references before invoking the resolver', async () => {
    const inherited = Object.create({
      'channel-inherited': 'env:INHERITED_SECRET',
    }) as Record<string, string>
    inherited['channel-enumerable'] = 'env:ENUMERABLE_SECRET'
    const resolveSecretReference = vi.fn(() =>
      resolveProviderChannelSecretReference('env:UNREACHABLE', {}))
    const probe = vi.fn(async () => true)

    const summaries = await runProviderChannelRecoveryCycle({
      clock,
      loadDueDegradedChannels: async () => [
        { ...channels()[0], id: 'channel-enumerable' },
        { ...channels()[0], id: 'channel-inherited' },
      ],
      loadKeyReferences: async () => inherited,
      probe,
      recordHealth: vi.fn(async () => undefined),
      resolveSecretReference,
    })

    expect(resolveSecretReference).not.toHaveBeenCalled()
    expect(probe).not.toHaveBeenCalled()
    expect(summaries).toEqual([
      { channelId: 'channel-enumerable', outcome: 'skipped_missing_secret' },
      { channelId: 'channel-inherited', outcome: 'skipped_missing_secret' },
    ])
    expect(JSON.stringify(summaries)).not.toContain('SECRET')
  })

  it('does not carry fetched base URLs or private fields into enumerable results', async () => {
    const source = {
      ...channels()[0],
      baseUrl: 'https://private.provider.example/v1?key=raw',
      keyReference: 'env:PRIVATE_PROVIDER_KEY',
    }
    const summaries = await runProviderChannelRecoveryCycle({
      clock,
      loadDueDegradedChannels: async () => [source],
      loadKeyReferences: async () => privateReferences(),
      probe: async () => false,
      recordHealth: async () => undefined,
      resolveSecretReference: reference =>
        resolveProviderChannelSecretReference(reference, {
          PRIVATE_PROVIDER_KEY: 'provider-credential',
        }),
    })

    const serialized = JSON.stringify(summaries)
    expect(summaries).toEqual([
      { channelId: 'channel-primary', outcome: 'skipped_invalid' },
    ])
    expect(serialized).not.toContain('private.provider.example')
    expect(serialized).not.toContain('PRIVATE_PROVIDER_KEY')
    expect(serialized).not.toContain('provider-credential')
  })
})
