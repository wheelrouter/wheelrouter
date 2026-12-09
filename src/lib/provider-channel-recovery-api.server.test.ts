import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  handleProviderChannelRecoveryRequest,
  type ProviderChannelRecoveryApiDependencies,
} from './provider-channel-recovery-api.server'
import { readProviderChannelRecoveryConfig } from './provider-channel-recovery-config'

const secret = 'provider-channel-recovery-secret-1234567890'

afterEach(() => vi.unstubAllEnvs())

function enable(overrides: Record<string, string> = {}) {
  vi.stubEnv('PROVIDER_CHANNEL_RECOVERY_ENABLED', 'true')
  vi.stubEnv('PROVIDER_CHANNEL_RECOVERY_SECRET', secret)
  for (const [name, value] of Object.entries(overrides)) vi.stubEnv(name, value)
}

function request(authorization = `Bearer ${secret}`, method = 'POST') {
  return new Request('https://gateway.example/api/internal/provider-channel-recovery', {
    method,
    headers: authorization ? { authorization } : {},
  })
}

function dependencies(
  run: ProviderChannelRecoveryApiDependencies['run'] = vi.fn(async () => []),
): ProviderChannelRecoveryApiDependencies {
  return {
    run,
    withLock: async work => ({ acquired: true, value: await work() }),
  }
}

describe('provider channel recovery configuration', () => {
  it('is disabled by default and rejects ambiguous enablement', () => {
    expect(readProviderChannelRecoveryConfig({})).toEqual({ enabled: false })
    expect(() => readProviderChannelRecoveryConfig({
      PROVIDER_CHANNEL_RECOVERY_ENABLED: 'yes',
    })).toThrow('must be true or false')
  })

  it('requires a long non-placeholder secret', () => {
    for (const value of [
      '',
      'short',
      'replace-me-with-a-real-secret-that-is-long-enough',
      'replace-with-a-real-secret-that-is-long-enough',
    ]) {
      expect(() => readProviderChannelRecoveryConfig({
        PROVIDER_CHANNEL_RECOVERY_ENABLED: 'true',
        PROVIDER_CHANNEL_RECOVERY_SECRET: value,
      })).toThrow('non-placeholder secret')
    }
  })

  it('uses safe defaults and accepts bounded overrides', () => {
    expect(readProviderChannelRecoveryConfig({
      PROVIDER_CHANNEL_RECOVERY_ENABLED: 'true',
      PROVIDER_CHANNEL_RECOVERY_SECRET: secret,
    })).toEqual({
      enabled: true,
      secret,
      batchLimit: 64,
      concurrency: 3,
      timeoutMs: 5_000,
    })
    expect(readProviderChannelRecoveryConfig({
      PROVIDER_CHANNEL_RECOVERY_ENABLED: 'true',
      PROVIDER_CHANNEL_RECOVERY_SECRET: secret,
      PROVIDER_CHANNEL_RECOVERY_BATCH_LIMIT: '12',
      PROVIDER_CHANNEL_RECOVERY_CONCURRENCY: '4',
      PROVIDER_CHANNEL_RECOVERY_TIMEOUT_MS: '9000',
    })).toMatchObject({ batchLimit: 12, concurrency: 4, timeoutMs: 9_000 })
  })

  it.each([
    ['PROVIDER_CHANNEL_RECOVERY_BATCH_LIMIT', '65'],
    ['PROVIDER_CHANNEL_RECOVERY_CONCURRENCY', '9'],
    ['PROVIDER_CHANNEL_RECOVERY_TIMEOUT_MS', '30001'],
    ['PROVIDER_CHANNEL_RECOVERY_TIMEOUT_MS', '1.5'],
    ['PROVIDER_CHANNEL_RECOVERY_CONCURRENCY', '0'],
  ])('rejects unsafe %s=%s', (name, value) => {
    expect(() => readProviderChannelRecoveryConfig({
      PROVIDER_CHANNEL_RECOVERY_ENABLED: 'true',
      PROVIDER_CHANNEL_RECOVERY_SECRET: secret,
      [name]: value,
    })).toThrow(name)
  })
})

describe('provider channel recovery internal handler', () => {
  it('is unreachable while disabled and fails closed for invalid configuration', async () => {
    const run = vi.fn(async () => [])
    expect((await handleProviderChannelRecoveryRequest(request(), dependencies(run))).status)
      .toBe(404)
    enable({ PROVIDER_CHANNEL_RECOVERY_SECRET: 'placeholder-secret-that-is-definitely-long' })
    const response = await handleProviderChannelRecoveryRequest(request(), dependencies(run))
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'provider_channel_recovery_unavailable' })
    expect(run).not.toHaveBeenCalled()
  })

  it('requires an exact bearer secret and never runs unauthorized work', async () => {
    enable()
    const run = vi.fn(async () => [])
    for (const authorization of ['', secret, 'Bearer wrong-secret', `bearer ${secret}`]) {
      const response = await handleProviderChannelRecoveryRequest(
        request(authorization),
        dependencies(run),
      )
      expect(response.status).toBe(401)
      expect(await response.json()).toEqual({ error: 'unauthorized' })
    }
    expect(run).not.toHaveBeenCalled()
  })

  it('distinguishes a successful empty recovery cycle from a failed load', async () => {
    enable()
    const response = await handleProviderChannelRecoveryRequest(
      request(),
      dependencies(vi.fn(async () => [])),
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      incomplete: false,
      total: 0,
      counts: {
        failed: 0,
        skipped_cooling: 0,
        skipped_disabled: 0,
        skipped_duplicate: 0,
        skipped_enabled: 0,
        skipped_invalid: 0,
        skipped_missing_secret: 0,
        succeeded: 0,
      },
    })
  })

  it('passes bounded settings through the lock and returns counts only', async () => {
    enable({
      PROVIDER_CHANNEL_RECOVERY_BATCH_LIMIT: '12',
      PROVIDER_CHANNEL_RECOVERY_CONCURRENCY: '4',
      PROVIDER_CHANNEL_RECOVERY_TIMEOUT_MS: '9000',
    })
    const run = vi.fn(async () => [
      { outcome: 'succeeded' as const, channelId: 'private-channel' },
      { outcome: 'failed' as const, url: 'https://private.provider.test' },
      { outcome: 'skipped_missing_secret' as const, reference: 'env:PRIVATE_KEY' },
    ])
    const response = await handleProviderChannelRecoveryRequest(request(), dependencies(run))
    const body = await response.json()
    expect(response.status).toBe(202)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(run).toHaveBeenCalledWith({ batchLimit: 12, concurrency: 4, timeoutMs: 9_000 })
    expect(body).toEqual({
      incomplete: true,
      total: 3,
      counts: {
        failed: 1,
        skipped_cooling: 0,
        skipped_disabled: 0,
        skipped_duplicate: 0,
        skipped_enabled: 0,
        skipped_invalid: 0,
        skipped_missing_secret: 1,
        succeeded: 1,
      },
    })
    expect(JSON.stringify(body)).not.toMatch(/private-channel|provider\.test|PRIVATE_KEY/)
  })

  it('rejects overlap and exposes only fixed errors from lock or run failures', async () => {
    enable()
    const overlap = await handleProviderChannelRecoveryRequest(request(), {
      run: vi.fn(async () => []),
      withLock: async () => ({ acquired: false }),
    })
    expect(overlap.status).toBe(409)
    expect(await overlap.json()).toEqual({
      error: 'provider_channel_recovery_already_running',
    })

    for (const deps of [
      dependencies(async () => { throw new Error('channel-id private URL raw secret') }),
      {
        run: vi.fn(async () => []),
        withLock: async () => { throw new Error('postgres://private-host') },
      } satisfies ProviderChannelRecoveryApiDependencies,
    ]) {
      const response = await handleProviderChannelRecoveryRequest(request(), deps)
      expect(response.status).toBe(503)
      expect(await response.json()).toEqual({ error: 'provider_channel_recovery_failed' })
      expect(response.headers.get('cache-control')).toBe('private, no-store')
    }
  })

  it('fails closed when an injected runner returns an unknown outcome', async () => {
    enable()
    const response = await handleProviderChannelRecoveryRequest(request(), dependencies(
      async () => [{ outcome: 'private-channel-id' }] as never,
    ))
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'provider_channel_recovery_failed' })
  })

  it('rejects non-POST methods without running work', async () => {
    enable()
    const run = vi.fn(async () => [])
    const response = await handleProviderChannelRecoveryRequest(
      request(`Bearer ${secret}`, 'GET'),
      dependencies(run),
    )
    expect(response.status).toBe(405)
    expect(await response.json()).toEqual({ error: 'method_not_allowed' })
    expect(run).not.toHaveBeenCalled()
  })
})
