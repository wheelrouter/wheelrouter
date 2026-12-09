import { AsyncLocalStorage } from 'node:async_hooks'

import type { ProviderChannelSecretStoreReader } from '#/lib/provider-channel-secret-store.server'

const providerChannelSecretStoreReaderContext =
  new AsyncLocalStorage<ProviderChannelSecretStoreReader | undefined>()

export function runWithProviderChannelSecretStoreReader<T>(
  reader: ProviderChannelSecretStoreReader | undefined,
  callback: () => T,
): T {
  return providerChannelSecretStoreReaderContext.run(reader, callback)
}

export function getProviderChannelSecretStoreReader():
  ProviderChannelSecretStoreReader | undefined {
  return providerChannelSecretStoreReaderContext.getStore()
}
