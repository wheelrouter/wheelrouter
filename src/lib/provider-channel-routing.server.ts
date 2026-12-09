import type { ProviderId } from '#/lib/ai/models'
import { managedProviderChannelProviders } from '#/lib/ai/provider-channel-provider-policy'
import type { RequiredProviderCapabilities } from '#/lib/ai/provider-capability-policy'
import {
  getProviderChannelNextRecoveryProbeAt,
  isProviderChannelRecoveryProbeDue,
} from '#/lib/ai/provider-channel-recovery-policy'
import {
  type ProviderChannelCandidate,
  selectProviderChannels,
} from '#/lib/ai/provider-channel-policy'
import {
  listProviderChannelsForRuntime,
  type ProviderChannelRuntimeRecord,
} from '#/lib/provider-channels.server'

const knownProviders = new Set<string>(managedProviderChannelProviders)
const dataPolicies = new Set(['standard', 'configurable', 'zero-data-retention'])
const statuses = new Set(['enabled', 'degraded'])

export type RuntimeProviderChannelSelectionInput = {
  allowedProviders?: readonly ProviderId[]
  model: string
  now?: Date
  providerOrder?: readonly ProviderId[]
  requestSeed?: string
  required: RequiredProviderCapabilities
  routingGroup?: string
}

/**
 * Loads the credential-free runtime inventory and applies the pure selection
 * policy. Secret resolution and provider dispatch deliberately stay outside
 * this bridge.
 */
export async function selectRuntimeProviderChannels(
  input: RuntimeProviderChannelSelectionInput,
): Promise<ProviderChannelRuntimeRecord[]> {
  if (!isValidInput(input)) return []

  let stored: unknown
  try {
    stored = await listProviderChannelsForRuntime({
      routingGroup: input.routingGroup,
    })
  } catch {
    // Inventory is optional routing input. Never fail a gateway request or log
    // database details, channel URLs, or credential metadata here.
    console.warn('Provider channel inventory unavailable (non-fatal).')
    return []
  }

  if (!Array.isArray(stored)) return []
  const channels = stored.flatMap((row) => {
    const channel = readSafeRuntimeRecord(row)
    return channel ? [channel] : []
  }).filter((channel) => channel.status !== 'degraded' || isProviderChannelRecoveryProbeDue({
    failureCount: channel.failureCount,
    lastFailureAt: channel.updatedAt,
    status: channel.status,
  }, input.now ?? new Date()))
  const recordsById = new Map(channels.map((channel) => [channel.id, channel]))
  const selected = selectProviderChannels({
    allowedProviders: input.allowedProviders,
    channels: channels.map(toCandidate),
    model: input.model,
    providerOrder: input.providerOrder,
    requestSeed: input.requestSeed,
    required: input.required,
    routingGroup: input.routingGroup,
  })

  return selected.flatMap((candidate) => {
    const record = recordsById.get(candidate.id)
    return record ? [record] : []
  })
}

function toCandidate(channel: ProviderChannelRuntimeRecord): ProviderChannelCandidate {
  return {
    failureCount: channel.failureCount,
    features: channel.features,
    id: channel.id,
    name: channel.name,
    priority: channel.priority,
    provider: channel.provider as ProviderId,
    routingGroup: channel.routingGroup,
    status: channel.status,
    supportedModels: channel.supportedModels,
    weight: channel.weight,
  }
}

function readSafeRuntimeRecord(input: unknown): ProviderChannelRuntimeRecord | null {
  if (!isRecord(input)) return null
  if (!isToken(input.id, 128) || !isBoundedString(input.name, 120)) return null
  if (typeof input.provider !== 'string' || !knownProviders.has(input.provider)) return null
  if (typeof input.status !== 'string' || !statuses.has(input.status)) return null
  if (!isToken(input.routingGroup, 64)) return null
  if (!isNonNegativeInteger(input.priority) || !isNonNegativeInteger(input.weight)) return null
  if (!isNonNegativeInteger(input.failureCount)) return null
  if (!isStringList(input.supportedModels, 100, 200) || !isStringList(input.regions, 50, 80)) return null
  if (!isRecord(input.features)) return null
  if (
    typeof input.features.streaming !== 'boolean' ||
    typeof input.features.structuredOutputs !== 'boolean' ||
    typeof input.features.tools !== 'boolean'
  ) return null
  if (typeof input.dataPolicy !== 'string' || !dataPolicies.has(input.dataPolicy)) return null
  if (input.baseUrl !== null && !isSafeBaseUrl(input.baseUrl)) return null
  if (
    input.lastHealthyAt !== null &&
    (!(input.lastHealthyAt instanceof Date) ||
      !Number.isSafeInteger(input.lastHealthyAt.getTime()) ||
      input.lastHealthyAt.getTime() < 0)
  ) return null
  if (
    !(input.updatedAt instanceof Date) ||
    !Number.isSafeInteger(input.updatedAt.getTime()) ||
    input.updatedAt.getTime() < 0
  ) return null

  return {
    baseUrl: input.baseUrl,
    dataPolicy: input.dataPolicy as ProviderChannelRuntimeRecord['dataPolicy'],
    failureCount: input.failureCount,
    features: {
      streaming: input.features.streaming,
      structuredOutputs: input.features.structuredOutputs,
      tools: input.features.tools,
    },
    id: input.id,
    lastHealthyAt: input.lastHealthyAt,
    name: input.name,
    nextRecoveryProbeAt: getProviderChannelNextRecoveryProbeAt({
      failureCount: input.failureCount,
      lastFailureAt: input.updatedAt,
      status: input.status as ProviderChannelRuntimeRecord['status'],
    }),
    priority: input.priority,
    provider: input.provider,
    regions: [...input.regions],
    routingGroup: input.routingGroup,
    status: input.status as ProviderChannelRuntimeRecord['status'],
    supportedModels: [...input.supportedModels],
    updatedAt: input.updatedAt,
    weight: input.weight,
  }
}

function isValidInput(input: RuntimeProviderChannelSelectionInput) {
  if (!isModelId(input.model)) return false
  if (input.routingGroup !== undefined && !isToken(input.routingGroup, 64)) return false
  if (input.requestSeed !== undefined && !isBoundedString(input.requestSeed, 256)) return false
  if (
    input.now !== undefined &&
    (!(input.now instanceof Date) ||
      !Number.isSafeInteger(input.now.getTime()) ||
      input.now.getTime() < 0)
  ) return false
  if (
    input.allowedProviders !== undefined &&
    (input.allowedProviders.length === 0 ||
      input.allowedProviders.some((provider) => !knownProviders.has(provider)))
  ) return false
  if (
    input.providerOrder !== undefined &&
    (!Array.isArray(input.providerOrder) || input.providerOrder.some((provider) => !knownProviders.has(provider)))
  ) return false
  return isRecord(input.required) &&
    typeof input.required.json === 'boolean' &&
    typeof input.required.stream === 'boolean' &&
    typeof input.required.tools === 'boolean'
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}

function isBoundedString(input: unknown, max: number): input is string {
  return typeof input === 'string' && input.length > 0 && input.length <= max
}

function isToken(input: unknown, max: number): input is string {
  return isBoundedString(input, max) && /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(input)
}

function isModelId(input: unknown): input is string {
  return isBoundedString(input, 200) && /^[A-Za-z0-9][A-Za-z0-9._~:/-]*$/.test(input)
}

function isNonNegativeInteger(input: unknown): input is number {
  return typeof input === 'number' && Number.isSafeInteger(input) && input >= 0
}

function isStringList(input: unknown, maxItems: number, maxLength: number): input is string[] {
  return Array.isArray(input) && input.length <= maxItems && input.every((value) => isToken(value, maxLength))
}

function isSafeBaseUrl(input: unknown): input is string {
  if (!isBoundedString(input, 2_048)) return false
  try {
    const url = new URL(input)
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash
  } catch {
    return false
  }
}
