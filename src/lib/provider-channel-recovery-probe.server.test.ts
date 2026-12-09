import { describe, expect, it, vi } from 'vitest'

import { resolveProviderChannelSecretReference } from './provider-channel-secret-reference.server'
import {
  inspectProviderChannelRecoverySourceIdentity,
  isProviderChannelRecoveryProbeClockTimeValid,
  type ProviderChannelRecoveryProbeCandidate,
  runProviderChannelRecoveryProbes,
} from './provider-channel-recovery-probe.server'

const now = new Date('2026-09-24T00:01:00.000Z')
const clock = {
  clearTimeout: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  now: () => now,
  setTimeout: (callback: () => void, delayMs: number) => setTimeout(callback, delayMs),
}

function credential(value = 'provider-secret') {
  return resolveProviderChannelSecretReference('env:PROVIDER_KEY', {
    PROVIDER_KEY: value,
  })
}

function candidate(
  patch: Partial<ProviderChannelRecoveryProbeCandidate> = {},
): ProviderChannelRecoveryProbeCandidate {
  return {
    baseUrl: 'https://api.openai.com/v1',
    credential: credential(),
    failureCount: 3,
    id: 'channel-primary',
    lastFailureAt: new Date('2026-09-24T00:00:00.000Z'),
    provider: 'openai',
    status: 'degraded',
    ...patch,
  }
}

describe('provider channel recovery source identity inspection', () => {
  it('returns a frozen canonical identity for an env-compatible channel', () => {
    const identity = inspectProviderChannelRecoverySourceIdentity({
      baseUrl: 'https://api.openai.com/v1',
      id: 'channel-env-primary',
      provider: 'openai',
    })

    expect(identity).toEqual({
      baseUrl: 'https://api.openai.com/v1',
      channelId: 'channel-env-primary',
      provider: 'openai',
      valid: true,
    })
    expect(Object.isFrozen(identity)).toBe(true)
  })

  it.each([
    {
      input: {
        baseUrl: 'https://api.openai.com/v1',
        id: 'https://secret.example/?key=raw',
        provider: 'openai',
      },
      result: { channelId: null, valid: false },
    },
    {
      input: {
        baseUrl: 'https://api.openai.com/v1',
        id: 'channel-unsupported',
        provider: 'unsupported-provider',
      },
      result: { channelId: 'channel-unsupported', valid: false },
    },
    {
      input: {
        baseUrl: 'https://user:password@api.openai.com/v1?token=raw#secret',
        id: 'channel-invalid-url',
        provider: 'openai',
      },
      result: { channelId: 'channel-invalid-url', valid: false },
    },
  ])('returns a frozen safe invalid result without echoing unsafe identity data', ({
    input,
    result,
  }) => {
    const identity = inspectProviderChannelRecoverySourceIdentity(input)

    expect(identity).toEqual(result)
    expect(Object.isFrozen(identity)).toBe(true)
    expect(JSON.stringify(identity)).not.toContain('password')
    expect(JSON.stringify(identity)).not.toContain('token=raw')
    expect(JSON.stringify(identity)).not.toContain('secret.example')
  })
})

describe('provider channel recovery probe clock validation', () => {
  it.each([
    new Date(0),
    new Date('2026-09-24T00:01:00.000Z'),
  ])('accepts a valid non-negative Date', (value) => {
    expect(isProviderChannelRecoveryProbeClockTimeValid(value)).toBe(true)
  })

  it('rejects an invalid Date', () => {
    expect(isProviderChannelRecoveryProbeClockTimeValid(new Date(Number.NaN)))
      .toBe(false)
  })

  it('rejects a Date before the Unix epoch', () => {
    expect(isProviderChannelRecoveryProbeClockTimeValid(new Date(-1))).toBe(false)
  })

  it.each([
    null,
    undefined,
    0,
    '2026-09-24T00:01:00.000Z',
    { getTime: () => 0 },
  ])('rejects a non-Date clock value', (value) => {
    expect(isProviderChannelRecoveryProbeClockTimeValid(value)).toBe(false)
  })
})

describe('provider channel recovery probe coordinator', () => {
  it('probes each due degraded channel once and records only fixed health results', async () => {
    const probe = vi.fn(async () => true)
    const recordHealth = vi.fn(async () => undefined)
    const summaries = await runProviderChannelRecoveryProbes({
      candidates: [candidate(), candidate()],
      clock,
      probe,
      recordHealth,
    })

    expect(probe).toHaveBeenCalledTimes(1)
    expect(probe).toHaveBeenCalledWith(expect.objectContaining({
      channelId: 'channel-primary',
      credential: 'provider-secret',
      signal: expect.any(AbortSignal),
    }))
    expect(recordHealth).toHaveBeenCalledWith({
      channelId: 'channel-primary',
      code: 'recovery_probe_succeeded',
      healthy: true,
    })
    expect(summaries).toEqual([
      { channelId: 'channel-primary', outcome: 'succeeded' },
      { channelId: 'channel-primary', outcome: 'skipped_duplicate' },
    ])
    expect(JSON.stringify({ summaries, health: recordHealth.mock.calls }))
      .not.toContain('provider-secret')
  })

  it('reads the clock once and reuses the snapshot for every candidate', async () => {
    const clockNow = vi.fn(() => now)
    const probe = vi.fn(async () => true)
    const recordHealth = vi.fn(async () => undefined)

    await expect(runProviderChannelRecoveryProbes({
      candidates: [
        candidate({ id: 'channel-one' }),
        candidate({ id: 'channel-two' }),
      ],
      clock: {
        ...clock,
        now: clockNow,
      },
      probe,
      recordHealth,
    })).resolves.toEqual([
      { channelId: 'channel-one', outcome: 'succeeded' },
      { channelId: 'channel-two', outcome: 'succeeded' },
    ])

    expect(clockNow).toHaveBeenCalledTimes(1)
    expect(probe).toHaveBeenCalledTimes(2)
    expect(recordHealth).toHaveBeenCalledTimes(2)
  })

  it('classifies duplicate IDs in input order before cooldown or credential inspection', async () => {
    const inspectDuplicateCredential = vi.fn(() => {
      throw new Error('duplicate credential must not be inspected')
    })
    const duplicateCredential = new Proxy(credential('duplicate-secret'), {
      getOwnPropertyDescriptor: inspectDuplicateCredential,
    })
    const probe = vi.fn(async () => true)
    const recordHealth = vi.fn(async () => undefined)

    const summaries = await runProviderChannelRecoveryProbes({
      candidates: [
        candidate(),
        candidate({
          credential: duplicateCredential,
          lastFailureAt: new Date('2026-09-24T00:00:59.000Z'),
        }),
        candidate({ id: 'channel-disabled', status: 'disabled' }),
      ],
      clock,
      probe,
      recordHealth,
    })

    expect(summaries).toEqual([
      { channelId: 'channel-primary', outcome: 'succeeded' },
      { channelId: 'channel-primary', outcome: 'skipped_duplicate' },
      { channelId: 'channel-disabled', outcome: 'skipped_disabled' },
    ])
    expect(inspectDuplicateCredential).not.toHaveBeenCalled()
    expect(probe).toHaveBeenCalledTimes(1)
    expect(probe).toHaveBeenCalledWith(expect.objectContaining({
      channelId: 'channel-primary',
    }))
    expect(recordHealth).toHaveBeenCalledTimes(1)
  })

  it('skips enabled, disabled, cooling, and unresolved-secret channels', async () => {
    const probe = vi.fn(async () => true)
    const recordHealth = vi.fn(async () => undefined)
    const summaries = await runProviderChannelRecoveryProbes({
      candidates: [
        candidate({ id: 'enabled', status: 'enabled' }),
        candidate({ id: 'disabled', status: 'disabled' }),
        candidate({
          id: 'cooling',
          lastFailureAt: new Date('2026-09-24T00:00:45.000Z'),
        }),
        candidate({
          credential: resolveProviderChannelSecretReference('env:MISSING', {}),
          id: 'missing-secret',
        }),
      ],
      clock,
      probe,
      recordHealth,
    })

    expect(summaries).toEqual([
      { channelId: 'enabled', outcome: 'skipped_enabled' },
      { channelId: 'disabled', outcome: 'skipped_disabled' },
      { channelId: 'cooling', outcome: 'skipped_cooling' },
      { channelId: 'missing-secret', outcome: 'skipped_missing_secret' },
    ])
    expect(probe).not.toHaveBeenCalled()
    expect(recordHealth).not.toHaveBeenCalled()
  })

  it('rejects forged enumerable credentials and masks malformed identifiers', async () => {
    const probe = vi.fn(async () => true)
    const recordHealth = vi.fn(async () => undefined)
    const summaries = await runProviderChannelRecoveryProbes({
      candidates: [
        candidate({
          credential: {
            configured: true,
            source: 'env',
            value: 'enumerable-secret',
          },
          id: 'forged',
        }),
        candidate({ id: 'https://secret.example/?key=raw' }),
      ],
      clock,
      probe,
      recordHealth,
    })

    expect(summaries).toEqual([
      { channelId: 'forged', outcome: 'skipped_missing_secret' },
      { channelId: null, outcome: 'skipped_invalid' },
    ])
    expect(JSON.stringify(summaries)).not.toContain('secret.example')
    expect(probe).not.toHaveBeenCalled()
  })

  it('bounds concurrency across due channels', async () => {
    let active = 0
    let maximumActive = 0
    const releases: Array<() => void> = []
    const probe = vi.fn(async () => {
      active += 1
      maximumActive = Math.max(maximumActive, active)
      await new Promise<void>((resolve) => releases.push(resolve))
      active -= 1
      return true
    })
    const pending = runProviderChannelRecoveryProbes({
      candidates: Array.from({ length: 5 }, (_, index) => candidate({ id: `channel-${index}` })),
      clock,
      concurrency: 2,
      probe,
      recordHealth: async () => undefined,
    })

    await vi.waitFor(() => expect(probe).toHaveBeenCalledTimes(2))
    releases.splice(0).forEach((release) => release())
    await vi.waitFor(() => expect(probe).toHaveBeenCalledTimes(4))
    releases.splice(0).forEach((release) => release())
    await vi.waitFor(() => expect(probe).toHaveBeenCalledTimes(5))
    releases.splice(0).forEach((release) => release())
    await pending
    expect(maximumActive).toBe(2)
  })

  it('aborts a timed-out probe and records a fixed failure without raw errors', async () => {
    vi.useFakeTimers()
    try {
      const timedClock = {
        clearTimeout: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>),
        now: () => now,
        setTimeout: (callback: () => void, delayMs: number) => setTimeout(callback, delayMs),
      }
      let signal: AbortSignal | undefined
      const probe = vi.fn(async (input: { signal: AbortSignal }) => {
        signal = input.signal
        return new Promise<boolean>(() => undefined)
      })
      const recordHealth = vi.fn(async () => undefined)
      const pending = runProviderChannelRecoveryProbes({
        candidates: [candidate()],
        clock: timedClock,
        probe,
        recordHealth,
        timeoutMs: 25,
      })
      await vi.advanceTimersByTimeAsync(25)

      await expect(pending).resolves.toEqual([
        { channelId: 'channel-primary', outcome: 'failed' },
      ])
      expect(signal?.aborted).toBe(true)
      expect(recordHealth).toHaveBeenCalledWith({
        channelId: 'channel-primary',
        code: 'recovery_probe_failed',
        healthy: false,
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('redacts thrown probe and recorder errors from the result', async () => {
    const recordHealth = vi.fn(async () => {
      throw new Error('database at secret.internal')
    })
    const summaries = await runProviderChannelRecoveryProbes({
      candidates: [candidate()],
      clock,
      probe: async () => {
        throw new Error('GET https://secret.internal?key=raw failed')
      },
      recordHealth,
    })

    expect(summaries).toEqual([
      { channelId: 'channel-primary', outcome: 'failed' },
    ])
    expect(JSON.stringify(summaries)).not.toContain('secret.internal')
    expect(recordHealth).toHaveBeenCalledWith({
      channelId: 'channel-primary',
      code: 'recovery_probe_failed',
      healthy: false,
    })
  })

  it('fails closed when a healthy probe cannot persist its health result', async () => {
    const recordHealth = vi.fn(async () => {
      throw new Error('postgres://private-host/provider-secret')
    })

    const summaries = await runProviderChannelRecoveryProbes({
      candidates: [candidate()],
      clock,
      probe: async () => true,
      recordHealth,
    })

    expect(summaries).toEqual([
      { channelId: 'channel-primary', outcome: 'failed' },
    ])
    expect(recordHealth).toHaveBeenCalledOnce()
    expect(JSON.stringify(summaries)).not.toMatch(/private-host|provider-secret/)
  })
})
