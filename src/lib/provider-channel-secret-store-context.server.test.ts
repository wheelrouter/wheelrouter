import { describe, expect, it, vi } from 'vitest'

import {
  getProviderChannelSecretStoreReader,
  runWithProviderChannelSecretStoreReader,
} from '#/lib/provider-channel-secret-store-context.server'
import type { ProviderChannelSecretStoreReader } from '#/lib/provider-channel-secret-store.server'

describe('provider channel secret-store reader context', () => {
  it('keeps readers request-scoped across asynchronous continuations', async () => {
    const first = vi.fn<ProviderChannelSecretStoreReader>()
    const second = vi.fn<ProviderChannelSecretStoreReader>()

    const [firstSeen, secondSeen] = await Promise.all([
      runWithProviderChannelSecretStoreReader(first, async () => {
        await Promise.resolve()
        return getProviderChannelSecretStoreReader()
      }),
      runWithProviderChannelSecretStoreReader(second, async () => {
        await Promise.resolve()
        return getProviderChannelSecretStoreReader()
      }),
    ])

    expect(firstSeen).toBe(first)
    expect(secondSeen).toBe(second)
    expect(getProviderChannelSecretStoreReader()).toBeUndefined()
  })

  it('restores the outer reader after a nested scope', async () => {
    const outer = vi.fn<ProviderChannelSecretStoreReader>()
    const inner = vi.fn<ProviderChannelSecretStoreReader>()

    await runWithProviderChannelSecretStoreReader(outer, async () => {
      expect(getProviderChannelSecretStoreReader()).toBe(outer)
      await runWithProviderChannelSecretStoreReader(inner, async () => {
        await Promise.resolve()
        expect(getProviderChannelSecretStoreReader()).toBe(inner)
      })
      expect(getProviderChannelSecretStoreReader()).toBe(outer)
      runWithProviderChannelSecretStoreReader(undefined, () => {
        expect(getProviderChannelSecretStoreReader()).toBeUndefined()
      })
      expect(getProviderChannelSecretStoreReader()).toBe(outer)
    })

    expect(getProviderChannelSecretStoreReader()).toBeUndefined()
  })
})
