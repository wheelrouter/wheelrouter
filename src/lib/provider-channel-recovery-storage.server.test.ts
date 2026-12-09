import { describe, expect, it, vi } from 'vitest'

import {
  loadDegradedProviderChannelsForRecovery,
  persistProviderChannelRecoveryResult,
  PROVIDER_CHANNEL_RECOVERY_STORAGE_LIMIT,
  type ProviderChannelRecoveryStorageDependencies,
  type ProviderChannelRecoveryStorageRow,
} from './provider-channel-recovery-storage.server'

const row = (
  patch: Partial<ProviderChannelRecoveryStorageRow> = {},
): ProviderChannelRecoveryStorageRow => ({
  baseUrl: 'https://provider.example/v1',
  failureCount: 3,
  id: 'channel_openai_primary',
  provider: 'openai',
  status: 'degraded',
  updatedAt: new Date('2026-09-24T00:00:00.000Z'),
  ...patch,
})

describe('provider channel recovery storage', () => {
  it('requests only bounded degraded managed rows and returns safe metadata', async () => {
    const loadRows = vi.fn(async () => [row()])

    const result = await loadDegradedProviderChannelsForRecovery({ loadRows })

    expect(loadRows).toHaveBeenCalledWith({
      limit: 64,
      providers: [
        'anthropic', 'baidu', 'bytedance-seed', 'deepseek', 'gemini', 'groq', 'mistral',
        'moonshotai', 'openai', 'qwen', 'tencent', 'together', 'xai', 'z-ai',
      ],
      status: 'degraded',
    })
    expect(PROVIDER_CHANNEL_RECOVERY_STORAGE_LIMIT).toBe(64)
    expect(result).toEqual([{
      baseUrl: 'https://provider.example/v1',
      failureCount: 3,
      id: 'channel_openai_primary',
      lastFailureAt: new Date('2026-09-24T00:00:00.000Z'),
      provider: 'openai',
      status: 'degraded',
    }])
    expect(result[0]).not.toHaveProperty('keyReference')
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result[0])).toBe(true)
  })

  it('preserves a successful empty load as a frozen no-work result', async () => {
    const result = await loadDegradedProviderChannelsForRecovery({
      loadRows: async () => [],
    })

    expect(result).toEqual([])
    expect(Object.isFrozen(result)).toBe(true)
  })

  it('excludes malformed, non-degraded, unmanaged, and unsafe URL rows', async () => {
    const result = await loadDegradedProviderChannelsForRecovery({
      loadRows: async () => [
        row({ id: 'enabled', status: 'enabled' }),
        row({ id: 'openrouter', provider: 'openrouter' }),
        row({ id: 'missing-url', baseUrl: null }),
        row({ id: 'http-url', baseUrl: 'http://provider.example/v1' }),
        row({ id: 'credential-url', baseUrl: 'https://user:secret@provider.example/v1' }),
        row({ id: 'query-url', baseUrl: 'https://provider.example/v1?key=secret' }),
        row({ id: 'bad-count', failureCount: 2 }),
        row({ id: 'bad-date', updatedAt: new Date(Number.NaN) }),
        row({ id: ' bad-id' }),
        row({ id: 'valid-anthropic', provider: 'anthropic' }),
      ],
    })

    expect(result.map(candidate => candidate.id)).toEqual(['valid-anthropic'])
  })

  it('caps and deterministically orders candidates', async () => {
    const rows = Array.from({ length: 70 }, (_, index) => row({
      id: `channel-${String(69 - index).padStart(2, '0')}`,
      provider: index % 2 === 0 ? 'xai' : 'openai',
      updatedAt: new Date(`2026-09-24T00:00:${String(index % 2).padStart(2, '0')}.000Z`),
    }))

    const result = await loadDegradedProviderChannelsForRecovery({
      loadRows: async () => rows,
    })

    expect(result).toHaveLength(64)
    expect(result.slice(0, 3).map(candidate => candidate.id)).toEqual([
      'channel-07', 'channel-09', 'channel-11',
    ])
    expect(result[31]?.provider).toBe('xai')
    expect(result[32]?.provider).toBe('openai')
  })

  it('fails closed when loading throws without logging raw errors', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const result = loadDegradedProviderChannelsForRecovery({
      loadRows: async () => { throw new Error('postgres://user:secret@private/db') },
    })
    await expect(result).rejects.toThrow(
      'Provider channel recovery storage load failed',
    )
    expect(consoleError).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it('rejects an invalid storage result instead of treating it as no channels', async () => {
    const loadRows = vi.fn(async () => null) as unknown as
      ProviderChannelRecoveryStorageDependencies['loadRows']

    await expect(loadDegradedProviderChannelsForRecovery({ loadRows }))
      .rejects.toThrow('Provider channel recovery storage load failed')
  })

  it.each([
    [{ channelId: 'channel-openai', code: 'recovery_probe_succeeded', healthy: true }, 'success'],
    [{ channelId: 'channel-openai', code: 'recovery_probe_failed', healthy: false }, 'failure'],
  ] as const)('delegates fixed %s results to the matching recorder', async (health, expected) => {
    const recordSuccess = vi.fn(async () => true)
    const recordFailure = vi.fn(async () => true)

    await expect(persistProviderChannelRecoveryResult(health, {
      recordFailure,
      recordSuccess,
    })).resolves.toBe(true)

    expect(recordSuccess).toHaveBeenCalledTimes(expected === 'success' ? 1 : 0)
    expect(recordFailure).toHaveBeenCalledTimes(expected === 'failure' ? 1 : 0)
    expect((expected === 'success' ? recordSuccess : recordFailure)).toHaveBeenCalledWith('channel-openai')
  })

  it('rejects inconsistent results and contains recorder errors without logging them', async () => {
    const recordSuccess = vi.fn(async () => { throw new Error('secret storage detail') })
    const recordFailure = vi.fn(async () => true)
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    await expect(persistProviderChannelRecoveryResult({
      channelId: 'channel-openai',
      code: 'recovery_probe_failed',
      healthy: true,
    }, { recordFailure, recordSuccess })).resolves.toBe(false)
    await expect(persistProviderChannelRecoveryResult({
      channelId: 'channel-openai',
      code: 'recovery_probe_succeeded',
      healthy: true,
    }, { recordFailure, recordSuccess })).resolves.toBe(false)

    expect(recordFailure).not.toHaveBeenCalled()
    expect(recordSuccess).toHaveBeenCalledTimes(1)
    expect(consoleError).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })
})
