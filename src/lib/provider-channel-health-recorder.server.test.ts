import { inspect } from 'node:util'

import { beforeEach, describe, expect, it, vi } from 'vitest'

const storage = vi.hoisted(() => ({
  failure: vi.fn(),
  success: vi.fn(),
}))

vi.mock('#/lib/provider-channels.server', () => ({
  recordProviderChannelFailure: storage.failure,
  recordProviderChannelSuccess: storage.success,
}))

const { recordProviderChannelDispatchHealth } = await import(
  './provider-channel-health-recorder.server'
)

describe('provider channel dispatch health recorder', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('maps fixed success and failure outcomes to the existing persistence functions', async () => {
    storage.success.mockResolvedValueOnce(true)
    storage.failure.mockResolvedValueOnce(true)

    await recordProviderChannelDispatchHealth({
      channelId: 'openai-primary',
      code: 'dispatch_succeeded',
      healthy: true,
    })
    await recordProviderChannelDispatchHealth({
      channelId: 'openai-secondary',
      code: 'dispatch_failed',
      healthy: false,
    })

    expect(storage.success).toHaveBeenCalledWith('openai-primary')
    expect(storage.failure).toHaveBeenCalledWith('openai-secondary')
  })

  it.each([
    null,
    {},
    { channelId: '', code: 'dispatch_succeeded', healthy: true },
    { channelId: ' contains spaces ', code: 'dispatch_failed', healthy: false },
    { channelId: 'valid', code: 'dispatch_succeeded', healthy: false },
    { channelId: 'valid', code: 'dispatch_failed', healthy: true },
    { channelId: 'valid', code: 'provider_error', healthy: false },
  ])('ignores invalid input without touching storage', async (input) => {
    await expect(recordProviderChannelDispatchHealth(input)).resolves.toBeUndefined()

    expect(storage.success).not.toHaveBeenCalled()
    expect(storage.failure).not.toHaveBeenCalled()
  })

  it('does not invoke getters while validating input', async () => {
    const input = Object.defineProperty({
      code: 'dispatch_succeeded',
      healthy: true,
    }, 'channelId', {
      enumerable: true,
      get() {
        throw new Error('private getter detail')
      },
    })

    await expect(recordProviderChannelDispatchHealth(input)).resolves.toBeUndefined()
    expect(storage.success).not.toHaveBeenCalled()
  })

  it.each(['success', 'failure'] as const)(
    'swallows %s storage errors without exposing their details',
    async (outcome) => {
      const rawError = 'postgres://user:secret@private.internal/provider-channel'
      const target = outcome === 'success' ? storage.success : storage.failure
      target.mockRejectedValueOnce(new Error(rawError))

      const result = recordProviderChannelDispatchHealth({
        channelId: 'openai-primary',
        code: outcome === 'success' ? 'dispatch_succeeded' : 'dispatch_failed',
        healthy: outcome === 'success',
      })

      await expect(result).resolves.toBeUndefined()
      expect(inspect(await result)).not.toContain(rawError)
    },
  )
})
