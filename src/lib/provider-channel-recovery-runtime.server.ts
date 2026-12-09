import { probeManagedProviderChannelHttpRecovery } from '#/lib/provider-channel-http-recovery-probe.server'
import { runProviderChannelRecoveryCycle } from '#/lib/provider-channel-recovery-composer.server'
import { loadProviderChannelKeyReferences } from '#/lib/provider-channel-key-reference-loader.server'
import {
  loadDegradedProviderChannelsForRecovery,
  persistProviderChannelRecoveryResult,
} from '#/lib/provider-channel-recovery-storage.server'
import { resolveProviderChannelSecretReference } from '#/lib/provider-channel-secret-reference.server'
import { getProviderChannelSecretStoreReader } from '#/lib/provider-channel-secret-store-context.server'
import {
  resolveProviderChannelSecretReferenceWithStore,
  type ProviderChannelSecretStoreReader,
} from '#/lib/provider-channel-secret-store.server'

export type ScheduledProviderChannelRecoveryInput = {
  batchLimit: number
  concurrency: number
  timeoutMs: number
}

export type ScheduledProviderChannelRecoveryDependencies = {
  environment?: NodeJS.ProcessEnv
  fetchImpl?: typeof fetch
  loadDueDegradedChannels?: typeof loadDegradedProviderChannelsForRecovery
  loadKeyReferences?: typeof loadProviderChannelKeyReferences
  now?: () => Date
  persistResult?: typeof persistProviderChannelRecoveryResult
  readSecret?: ProviderChannelSecretStoreReader
}

/**
 * Production composition root for one bounded recovery cycle. The scheduler
 * owns authentication and overlap protection; this function owns only the
 * existing storage, reference resolution, HTTP probe, and health adapters.
 */
export async function runScheduledProviderChannelRecovery(
  input: ScheduledProviderChannelRecoveryInput,
  dependencies: ScheduledProviderChannelRecoveryDependencies = {},
) {
  const loadChannels = dependencies.loadDueDegradedChannels ??
    loadDegradedProviderChannelsForRecovery
  const loadReferences = dependencies.loadKeyReferences ??
    loadProviderChannelKeyReferences
  const persistResult = dependencies.persistResult ??
    persistProviderChannelRecoveryResult
  const environment = dependencies.environment ?? process.env
  const fetchImpl = dependencies.fetchImpl ?? fetch
  const now = dependencies.now ?? (() => new Date())
  const readSecret = dependencies.readSecret ?? getProviderChannelSecretStoreReader()

  return runProviderChannelRecoveryCycle({
    clock: {
      clearTimeout: handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
      now,
      setTimeout: (callback, delayMs) => setTimeout(callback, delayMs),
    },
    concurrency: input.concurrency,
    loadDueDegradedChannels: async () =>
      (await loadChannels()).slice(0, input.batchLimit),
    loadKeyReferences: loadReferences,
    probe: probeInput => probeManagedProviderChannelHttpRecovery(
      probeInput,
      fetchImpl,
    ),
    recordHealth: async result => {
      const persisted = await persistResult(result)
      if (!persisted) {
        throw new Error('Provider channel recovery health was not persisted')
      }
    },
    resolveSecretReference: reference => readSecret
      ? resolveProviderChannelSecretReferenceWithStore(reference, {
          environment,
          readSecret,
          timeoutMs: input.timeoutMs,
        })
      : resolveProviderChannelSecretReference(reference, environment),
    timeoutMs: input.timeoutMs,
  })
}
