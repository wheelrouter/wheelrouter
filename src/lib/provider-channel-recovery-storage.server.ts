import { and, asc, eq, inArray } from 'drizzle-orm'

import { db } from '#/db'
import { providerChannel } from '#/db/schema'
import {
  isManagedProviderChannelProvider,
  managedProviderChannelProviders,
} from '#/lib/ai/provider-channel-provider-policy'
import type { ProviderChannelRecoveryProbeHealthResult } from '#/lib/provider-channel-recovery-probe.server'
import {
  PROVIDER_CHANNEL_DEGRADED_THRESHOLD,
  PROVIDER_CHANNEL_FAILURE_COUNT_MAX,
  recordProviderChannelFailure,
  recordProviderChannelSuccess,
} from '#/lib/provider-channels.server'

export const PROVIDER_CHANNEL_RECOVERY_STORAGE_LIMIT = 64

const channelId = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/

export type ProviderChannelRecoveryStorageCandidate = {
  baseUrl: string
  failureCount: number
  id: string
  lastFailureAt: Date
  provider: (typeof managedProviderChannelProviders)[number]
  status: 'degraded'
}

export type ProviderChannelRecoveryStorageRow = {
  baseUrl: unknown
  failureCount: unknown
  id: unknown
  provider: unknown
  status: unknown
  updatedAt: unknown
}

export type ProviderChannelRecoveryStorageDependencies = {
  loadRows(input: {
    limit: number
    providers: readonly string[]
    status: 'degraded'
  }): Promise<readonly ProviderChannelRecoveryStorageRow[]>
  recordFailure(channelId: string): Promise<boolean>
  recordSuccess(channelId: string): Promise<boolean>
}

const defaultDependencies: ProviderChannelRecoveryStorageDependencies = {
  loadRows: async ({ limit, providers, status }) => db
    .select({
      baseUrl: providerChannel.baseUrl,
      failureCount: providerChannel.failureCount,
      id: providerChannel.id,
      provider: providerChannel.provider,
      status: providerChannel.status,
      updatedAt: providerChannel.updatedAt,
    })
    .from(providerChannel)
    .where(and(
      eq(providerChannel.status, status),
      inArray(providerChannel.provider, [...providers]),
    ))
    .orderBy(
      asc(providerChannel.updatedAt),
      asc(providerChannel.provider),
      asc(providerChannel.id),
    )
    .limit(limit),
  recordFailure: recordProviderChannelFailure,
  recordSuccess: recordProviderChannelSuccess,
}

/** Loads bounded, credential-free recovery metadata and fails closed per row. */
export async function loadDegradedProviderChannelsForRecovery(
  dependencies: Partial<ProviderChannelRecoveryStorageDependencies> = {},
): Promise<readonly ProviderChannelRecoveryStorageCandidate[]> {
  const loadRows = dependencies.loadRows ?? defaultDependencies.loadRows
  let rows: readonly ProviderChannelRecoveryStorageRow[]
  try {
    rows = await loadRows(Object.freeze({
      limit: PROVIDER_CHANNEL_RECOVERY_STORAGE_LIMIT,
      providers: managedProviderChannelProviders,
      status: 'degraded' as const,
    }))
  } catch {
    throw new Error('Provider channel recovery storage load failed')
  }
  if (!Array.isArray(rows)) {
    throw new Error('Provider channel recovery storage load failed')
  }

  const candidates = rows
    .slice(0, PROVIDER_CHANNEL_RECOVERY_STORAGE_LIMIT)
    .map(toCandidate)
    .filter((candidate): candidate is ProviderChannelRecoveryStorageCandidate => candidate !== null)
    .sort(compareCandidates)

  return Object.freeze(candidates.map(candidate => Object.freeze(candidate)))
}

/** Persists only the coordinator's fixed health classification. */
export async function persistProviderChannelRecoveryResult(
  result: ProviderChannelRecoveryProbeHealthResult,
  dependencies: Partial<ProviderChannelRecoveryStorageDependencies> = {},
): Promise<boolean> {
  if (!isFixedResult(result)) return false
  const record = result.healthy
    ? dependencies.recordSuccess ?? defaultDependencies.recordSuccess
    : dependencies.recordFailure ?? defaultDependencies.recordFailure
  try {
    return await record(result.channelId)
  } catch {
    // Storage failures may contain connection or secret details. Never log or
    // expose the raw exception from this boundary.
    return false
  }
}

function toCandidate(
  row: ProviderChannelRecoveryStorageRow,
): ProviderChannelRecoveryStorageCandidate | null {
  if (row.status !== 'degraded') return null
  if (typeof row.id !== 'string' || !channelId.test(row.id)) return null
  if (!isManagedProviderChannelProvider(row.provider)) return null
  const baseUrl = readSafeBaseUrl(row.baseUrl)
  if (!baseUrl) return null
  if (
    typeof row.failureCount !== 'number' ||
    !Number.isSafeInteger(row.failureCount) ||
    row.failureCount < PROVIDER_CHANNEL_DEGRADED_THRESHOLD ||
    row.failureCount > PROVIDER_CHANNEL_FAILURE_COUNT_MAX
  ) return null
  if (!(row.updatedAt instanceof Date)) return null
  const updatedAtMs = row.updatedAt.getTime()
  if (!Number.isSafeInteger(updatedAtMs) || updatedAtMs < 0) return null

  return {
    baseUrl,
    failureCount: row.failureCount,
    id: row.id,
    lastFailureAt: new Date(updatedAtMs),
    provider: row.provider,
    status: 'degraded',
  }
}

function readSafeBaseUrl(input: unknown): string | null {
  if (typeof input !== 'string' || input.length === 0 || input.length > 2_048) return null
  try {
    const url = new URL(input)
    return url.protocol === 'https:' && !url.username && !url.password &&
      !url.search && !url.hash
      ? url.toString()
      : null
  } catch {
    return null
  }
}

function compareCandidates(
  left: ProviderChannelRecoveryStorageCandidate,
  right: ProviderChannelRecoveryStorageCandidate,
): number {
  const byFailureTime = left.lastFailureAt.getTime() - right.lastFailureAt.getTime()
  if (byFailureTime !== 0) return byFailureTime
  if (left.provider !== right.provider) return left.provider < right.provider ? -1 : 1
  return left.id === right.id ? 0 : left.id < right.id ? -1 : 1
}

function isFixedResult(
  result: ProviderChannelRecoveryProbeHealthResult,
): boolean {
  if (!result || typeof result !== 'object' || !channelId.test(result.channelId)) return false
  return result.healthy === true
    ? result.code === 'recovery_probe_succeeded'
    : result.healthy === false && result.code === 'recovery_probe_failed'
}
