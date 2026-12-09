import type { ProviderChannelKeyReferenceMap } from '#/lib/provider-channel-key-reference-loader.server'
import { isProviderChannelRecoveryProbeDue } from '#/lib/ai/provider-channel-recovery-policy'
import {
  type ProviderChannelRecoveryProbeClock,
  type ProviderChannelRecoveryProbeHealthResult,
  type ProviderChannelRecoveryProbeSummary,
  inspectProviderChannelRecoverySourceIdentity,
  isProviderChannelRecoveryProbeClockTimeValid,
  runProviderChannelRecoveryProbes,
} from '#/lib/provider-channel-recovery-probe.server'
import type { ProviderChannelSecretReferenceResolution } from '#/lib/provider-channel-secret-reference.server'

const CHANNEL_LIMIT = 64
const channelId = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/

export type ProviderChannelRecoverySource = {
  baseUrl: string | null
  failureCount: number
  id: string
  lastFailureAt: Date
  provider: string
  status: 'degraded'
}

export type RunProviderChannelRecoveryCycleInput = {
  clock: ProviderChannelRecoveryProbeClock
  concurrency?: number
  loadDueDegradedChannels(): Promise<readonly ProviderChannelRecoverySource[]>
  loadKeyReferences(
    channelIds: readonly string[],
  ): Promise<ProviderChannelKeyReferenceMap>
  probe(input: {
    baseUrl: string
    channelId: string
    credential: string
    provider: import('#/lib/ai/models').ProviderId
    signal: AbortSignal
  }): Promise<boolean>
  recordHealth(result: ProviderChannelRecoveryProbeHealthResult): Promise<void>
  resolveSecretReference(
    reference: string,
  ): ProviderChannelSecretReferenceResolution | Promise<ProviderChannelSecretReferenceResolution>
  timeoutMs?: number
}

/**
 * Composes the private recovery-probe dependencies without owning any storage,
 * secret-store, or Provider I/O. Only safe channel metadata enters the
 * coordinator, and the returned receipt cannot enumerate credential inputs.
 */
export async function runProviderChannelRecoveryCycle(
  input: RunProviderChannelRecoveryCycleInput,
): Promise<readonly ProviderChannelRecoveryProbeSummary[]> {
  const channels = await loadChannelsSafely(input.loadDueDegradedChannels)
  if (channels.length === 0) return Object.freeze([])

  let observedNow: Date
  try {
    const value = input.clock.now()
    if (!isProviderChannelRecoveryProbeClockTimeValid(value)) {
      return invalidClockSummaries(channels)
    }
    observedNow = new Date(value.getTime())
  } catch {
    return Object.freeze([])
  }

  const seenChannelIds = new Set<string>()
  const prepared = channels.map((channel) => {
    const identity = inspectProviderChannelRecoverySourceIdentity(channel)
    if (!identity.valid) {
      return Object.freeze({
        channel: null,
        summary: Object.freeze({
          channelId: identity.channelId,
          outcome: 'skipped_invalid' as const,
        }),
      })
    }
    if (seenChannelIds.has(identity.channelId)) {
      return Object.freeze({
        channel: null,
        summary: Object.freeze({
          channelId: identity.channelId,
          outcome: 'skipped_duplicate' as const,
        }),
      })
    }
    seenChannelIds.add(identity.channelId)
    if (!isProviderChannelRecoveryProbeDue({
      failureCount: channel.failureCount,
      lastFailureAt: channel.lastFailureAt,
      status: channel.status,
    }, observedNow)) {
      return Object.freeze({
        channel: null,
        summary: Object.freeze({
          channelId: identity.channelId,
          outcome: 'skipped_cooling' as const,
        }),
      })
    }
    return Object.freeze({
      channel: Object.freeze({
          ...channel,
          baseUrl: identity.baseUrl,
          id: identity.channelId,
          provider: identity.provider,
      }),
      summary: null,
    })
  })
  const validChannels = prepared.flatMap(item => item.channel ? [item.channel] : [])
  if (validChannels.length === 0) {
    return Object.freeze(prepared.map(item => item.summary!))
  }

  const ids = readReferenceIds(validChannels)
  const references = await loadReferencesSafely(input.loadKeyReferences, ids)
  const candidates = await Promise.all(validChannels.map(async (channel) => ({
    baseUrl: channel.baseUrl,
    credential: await resolveReferenceSafely(
      input.resolveSecretReference,
      readPrivateReference(references, channel.id),
    ),
    failureCount: channel.failureCount,
    id: channel.id,
    lastFailureAt: channel.lastFailureAt,
    provider: channel.provider,
    status: channel.status,
  })))

  try {
    const summaries = await runProviderChannelRecoveryProbes({
      candidates,
      clock: {
        clearTimeout: handle => input.clock.clearTimeout(handle),
        now: () => observedNow,
        setTimeout: (callback, delayMs) =>
          input.clock.setTimeout(callback, delayMs),
      },
      concurrency: input.concurrency,
      probe: input.probe,
      recordHealth: async (result) => input.recordHealth(Object.freeze({
        channelId: result.channelId,
        code: result.healthy
          ? 'recovery_probe_succeeded'
          : 'recovery_probe_failed',
        healthy: result.healthy === true,
      })),
      timeoutMs: input.timeoutMs,
    })
    let validIndex = 0
    return Object.freeze(prepared.map(item => Object.freeze(
      item.summary ?? { ...summaries[validIndex++] },
    )))
  } catch {
    // Injected clocks and other orchestration dependencies may fail. Their raw
    // errors can contain infrastructure details, so this boundary fails closed.
    return Object.freeze([])
  }
}

function invalidClockSummaries(
  channels: readonly ProviderChannelRecoverySource[],
): readonly ProviderChannelRecoveryProbeSummary[] {
  return Object.freeze(channels.map(channel => {
    const identity = inspectProviderChannelRecoverySourceIdentity(channel)
    return Object.freeze({
      channelId: identity.channelId,
      outcome: 'skipped_invalid' as const,
    })
  }))
}

async function loadChannelsSafely(
  load: RunProviderChannelRecoveryCycleInput['loadDueDegradedChannels'],
): Promise<readonly ProviderChannelRecoverySource[]> {
  try {
    const channels = await load()
    if (!Array.isArray(channels)) {
      throw new Error('Invalid provider channel recovery source result')
    }
    return channels.slice(0, CHANNEL_LIMIT)
  } catch {
    throw new Error('Provider channel recovery source load failed')
  }
}

function readReferenceIds(
  channels: readonly ProviderChannelRecoverySource[],
): readonly string[] {
  const seen = new Set<string>()
  const ids: string[] = []
  for (const channel of channels) {
    if (!channelId.test(channel.id) || seen.has(channel.id)) continue
    seen.add(channel.id)
    ids.push(channel.id)
  }
  return Object.freeze(ids)
}

async function loadReferencesSafely(
  load: RunProviderChannelRecoveryCycleInput['loadKeyReferences'],
  ids: readonly string[],
): Promise<ProviderChannelKeyReferenceMap> {
  if (ids.length === 0) return emptyReferenceMap()
  try {
    const references = await load(ids)
    return references && typeof references === 'object'
      ? references
      : emptyReferenceMap()
  } catch {
    return emptyReferenceMap()
  }
}

function readPrivateReference(
  references: ProviderChannelKeyReferenceMap,
  id: string,
): string | null {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(references, id)
    return descriptor?.enumerable === false &&
      'value' in descriptor && typeof descriptor.value === 'string'
      ? descriptor.value
      : null
  } catch {
    return null
  }
}

async function resolveReferenceSafely(
  resolve: RunProviderChannelRecoveryCycleInput['resolveSecretReference'],
  reference: string | null,
): Promise<ProviderChannelSecretReferenceResolution> {
  if (!reference) return unresolvedCredential()
  try {
    return await resolve(reference)
  } catch {
    return unresolvedCredential()
  }
}

function unresolvedCredential(): ProviderChannelSecretReferenceResolution {
  return Object.freeze({
    code: 'invalid_reference',
    configured: false,
    source: 'env',
  })
}

function emptyReferenceMap(): ProviderChannelKeyReferenceMap {
  return Object.freeze(Object.create(null) as Record<string, string>)
}
