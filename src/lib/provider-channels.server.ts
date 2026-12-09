import { randomUUID } from 'node:crypto'

import { asc, eq, inArray, sql } from 'drizzle-orm'

import { db } from '#/db'
import { providerChannel } from '#/db/schema'
import { getProviderChannelNextRecoveryProbeAt } from '#/lib/ai/provider-channel-recovery-policy'
import { managedProviderChannelProviders } from '#/lib/ai/provider-channel-provider-policy'
import { parseProviderChannelSecretReference } from '#/lib/provider-channel-secret-reference-parser'

export const PROVIDER_CHANNEL_DEGRADED_THRESHOLD = 3
export const PROVIDER_CHANNEL_FAILURE_COUNT_MAX = 1_000

const statuses = new Set(['enabled', 'degraded', 'disabled'])
const dataPolicies = new Set(['standard', 'configurable', 'zero-data-retention'])
const providers = new Set<string>(managedProviderChannelProviders)

type ProviderChannelStatus = 'enabled' | 'degraded' | 'disabled'
type ProviderChannelDataPolicy = 'standard' | 'configurable' | 'zero-data-retention'

export type ProviderChannelMutationInput = {
  baseUrl?: unknown
  dataPolicy?: unknown
  keyReference?: unknown
  name?: unknown
  priority?: unknown
  provider?: unknown
  regions?: unknown
  routingGroup?: unknown
  status?: unknown
  supportedModels?: unknown
  supportsStreaming?: unknown
  supportsStructuredOutputs?: unknown
  supportsTools?: unknown
  weight?: unknown
}

export type ProviderChannelSafeRecord = {
  baseUrl: string | null
  createdAt: Date
  dataPolicy: ProviderChannelDataPolicy
  failureCount: number
  features: {
    streaming: boolean
    structuredOutputs: boolean
    tools: boolean
  }
  id: string
  keyConfigured: boolean
  lastErrorCode: 'provider_request_failed' | null
  lastHealthyAt: Date | null
  name: string
  nextRecoveryProbeAt: Date | null
  priority: number
  provider: string
  regions: string[]
  routingGroup: string
  status: ProviderChannelStatus
  supportedModels: string[]
  updatedAt: Date
  weight: number
}

export type ProviderChannelRuntimeRecord = Omit<
  ProviderChannelSafeRecord,
  'createdAt' | 'keyConfigured' | 'lastErrorCode'
>

export type ProviderChannelValidationError =
  | 'invalid_base_url'
  | 'invalid_capability'
  | 'invalid_data_policy'
  | 'invalid_id'
  | 'invalid_key_reference'
  | 'invalid_name'
  | 'invalid_priority'
  | 'invalid_provider'
  | 'invalid_regions'
  | 'invalid_routing_group'
  | 'invalid_status'
  | 'invalid_supported_models'
  | 'invalid_update'
  | 'invalid_weight'

export async function listProviderChannelsForOperator(): Promise<ProviderChannelSafeRecord[]> {
  const rows = await db
    .select()
    .from(providerChannel)
    .orderBy(asc(providerChannel.provider), asc(providerChannel.priority), asc(providerChannel.name))
  return rows.map(toSafeRecord)
}

export async function listProviderChannelsForRuntime(input?: {
  routingGroup?: string
}): Promise<ProviderChannelRuntimeRecord[]> {
  const routingGroup = input?.routingGroup === undefined
    ? null
    : readBoundedToken(input.routingGroup, 80)
  if (input?.routingGroup !== undefined && !routingGroup) return []

  const active = inArray(providerChannel.status, ['enabled', 'degraded'])
  const rows = await db
    .select()
    .from(providerChannel)
    .where(routingGroup ? sql`${active} and ${providerChannel.routingGroup} = ${routingGroup}` : active)
    .orderBy(asc(providerChannel.priority), asc(providerChannel.provider), asc(providerChannel.name))

  return rows.map((row) => {
    const { createdAt: _createdAt, keyConfigured: _keyConfigured, lastErrorCode: _lastErrorCode, ...runtime } = toSafeRecord(row)
    return runtime
  })
}

export async function createProviderChannelForOperator(input: ProviderChannelMutationInput) {
  const normalized = normalizeMutation(input, false)
  if ('error' in normalized) return normalized
  const now = new Date()
  const [row] = await db.insert(providerChannel).values({
    ...normalized.value,
    createdAt: now,
    failureCount: 0,
    id: randomUUID(),
    lastErrorMessage: null,
    lastHealthyAt: null,
    name: normalized.value.name!,
    provider: normalized.value.provider!,
    updatedAt: now,
  }).returning()
  return row ? toSafeRecord(row) : null
}

export async function updateProviderChannelForOperator(
  id: string,
  input: ProviderChannelMutationInput,
) {
  if (!readBoundedToken(id, 160)) return { error: 'invalid_id' as const }
  const normalized = normalizeMutation(input, true)
  if ('error' in normalized) return normalized
  const [row] = await db.update(providerChannel).set({
    ...normalized.value,
    updatedAt: new Date(),
  }).where(eq(providerChannel.id, id)).returning()
  return row ? toSafeRecord(row) : null
}

export async function recordProviderChannelSuccess(id: string): Promise<boolean> {
  if (!readBoundedToken(id, 160)) return false
  const now = new Date()
  const [row] = await db.update(providerChannel).set({
    failureCount: 0,
    lastErrorMessage: null,
    lastHealthyAt: now,
    status: sql`case when ${providerChannel.status} = 'degraded' then 'enabled' else ${providerChannel.status} end`,
    updatedAt: now,
  }).where(eq(providerChannel.id, id)).returning({ id: providerChannel.id })
  return Boolean(row)
}

export async function recordProviderChannelFailure(id: string): Promise<boolean> {
  if (!readBoundedToken(id, 160)) return false
  const nextFailureCount = sql`least(${providerChannel.failureCount} + 1, ${PROVIDER_CHANNEL_FAILURE_COUNT_MAX})`
  const [row] = await db.update(providerChannel).set({
    failureCount: nextFailureCount,
    // Persist a fixed category only. Raw provider errors may contain secrets.
    lastErrorMessage: 'provider_request_failed',
    status: sql`case when ${providerChannel.status} = 'disabled' then 'disabled' when ${nextFailureCount} >= ${PROVIDER_CHANNEL_DEGRADED_THRESHOLD} then 'degraded' else ${providerChannel.status} end`,
    updatedAt: new Date(),
  }).where(eq(providerChannel.id, id)).returning({ id: providerChannel.id })
  return Boolean(row)
}

function normalizeMutation(input: ProviderChannelMutationInput, partial: boolean):
  | { error: ProviderChannelValidationError }
  | { value: Partial<typeof providerChannel.$inferInsert> } {
  const value: Partial<typeof providerChannel.$inferInsert> = {}

  if ('provider' in input || !partial) {
    const provider = readBoundedToken(input.provider, 80)
    if (!provider || !providers.has(provider)) return { error: 'invalid_provider' }
    value.provider = provider
  }
  if ('name' in input || !partial) {
    const name = readBoundedString(input.name, 120)
    if (!name) return { error: 'invalid_name' }
    value.name = name
  }
  if ('status' in input || !partial) {
    const status = input.status ?? 'enabled'
    if (typeof status !== 'string' || !statuses.has(status)) return { error: 'invalid_status' }
    value.status = status as ProviderChannelStatus
    value.disabledAt = status === 'disabled' ? new Date() : null
  }
  if ('routingGroup' in input || !partial) {
    const routingGroup = input.routingGroup ?? 'default'
    const normalized = readBoundedToken(routingGroup, 80)
    if (!normalized) return { error: 'invalid_routing_group' }
    value.routingGroup = normalized
  }
  if ('priority' in input || !partial) {
    const priority = input.priority ?? 100
    if (!isBoundedInteger(priority, 0, 10_000)) return { error: 'invalid_priority' }
    value.priority = priority
  }
  if ('weight' in input || !partial) {
    const weight = input.weight ?? 100
    if (!isBoundedInteger(weight, 0, 10_000)) return { error: 'invalid_weight' }
    value.weight = weight
  }
  if ('baseUrl' in input) {
    if (input.baseUrl === null) value.baseUrl = null
    else {
      const baseUrl = readHttpsUrl(input.baseUrl)
      if (!baseUrl) return { error: 'invalid_base_url' }
      value.baseUrl = baseUrl
    }
  }
  if ('keyReference' in input) {
    if (input.keyReference === null) value.keyReference = null
    else {
      const keyReference = readKeyReference(input.keyReference)
      if (!keyReference) return { error: 'invalid_key_reference' }
      value.keyReference = keyReference
    }
  }
  if ('supportedModels' in input || !partial) {
    const models = input.supportedModels ?? []
    const normalized = readStringList(models, 100, 160)
    if (!normalized) return { error: 'invalid_supported_models' }
    value.supportedModels = JSON.stringify(normalized)
  }
  if ('regions' in input || !partial) {
    const regions = input.regions ?? []
    const normalized = readStringList(regions, 50, 80)
    if (!normalized) return { error: 'invalid_regions' }
    value.regions = JSON.stringify(normalized)
  }
  if ('dataPolicy' in input || !partial) {
    const dataPolicy = input.dataPolicy ?? 'standard'
    if (typeof dataPolicy !== 'string' || !dataPolicies.has(dataPolicy)) return { error: 'invalid_data_policy' }
    value.dataPolicy = dataPolicy
  }
  for (const [key, column] of [
    ['supportsStreaming', 'supportsStreaming'],
    ['supportsStructuredOutputs', 'supportsStructuredOutputs'],
    ['supportsTools', 'supportsTools'],
  ] as const) {
    if (key in input || !partial) {
      const capability = input[key] ?? false
      if (typeof capability !== 'boolean') return { error: 'invalid_capability' }
      value[column] = capability
    }
  }
  if (partial && Object.keys(value).length === 0) return { error: 'invalid_update' }
  return { value }
}

function toSafeRecord(row: typeof providerChannel.$inferSelect): ProviderChannelSafeRecord {
  const status = statuses.has(row.status)
    ? row.status as ProviderChannelStatus
    : 'disabled'
  return {
    baseUrl: row.baseUrl,
    createdAt: row.createdAt,
    dataPolicy: dataPolicies.has(row.dataPolicy) ? row.dataPolicy as ProviderChannelDataPolicy : 'standard',
    failureCount: Math.max(0, Math.min(row.failureCount, PROVIDER_CHANNEL_FAILURE_COUNT_MAX)),
    features: {
      streaming: row.supportsStreaming,
      structuredOutputs: row.supportsStructuredOutputs,
      tools: row.supportsTools,
    },
    id: row.id,
    keyConfigured: Boolean(row.keyReference),
    lastErrorCode: row.lastErrorMessage === 'provider_request_failed' ? row.lastErrorMessage : null,
    lastHealthyAt: row.lastHealthyAt,
    name: row.name,
    nextRecoveryProbeAt: getProviderChannelNextRecoveryProbeAt({
      failureCount: row.failureCount,
      lastFailureAt: row.updatedAt,
      status,
    }),
    priority: row.priority,
    provider: row.provider,
    regions: readStoredStringList(row.regions),
    routingGroup: row.routingGroup,
    status,
    supportedModels: readStoredStringList(row.supportedModels),
    updatedAt: row.updatedAt,
    weight: row.weight,
  }
}

function readBoundedString(input: unknown, max: number): string | null {
  if (typeof input !== 'string') return null
  const value = input.trim()
  return value.length > 0 && value.length <= max ? value : null
}

function readBoundedToken(input: unknown, max: number): string | null {
  const value = readBoundedString(input, max)
  return value && /^[a-z0-9][a-z0-9._:/-]*$/i.test(value) ? value : null
}

function readHttpsUrl(input: unknown): string | null {
  const value = readBoundedString(input, 2_048)
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash
      ? url.toString()
      : null
  } catch {
    return null
  }
}

function readKeyReference(input: unknown): string | null {
  return typeof input === 'string' && parseProviderChannelSecretReference(input)
    ? input
    : null
}

function isBoundedInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

function readStringList(input: unknown, maxItems: number, maxItemLength: number): string[] | null {
  if (!Array.isArray(input) || input.length > maxItems) return null
  const values: string[] = []
  for (const item of input) {
    const value = readBoundedToken(item, maxItemLength)
    if (!value) return null
    if (!values.includes(value)) values.push(value)
  }
  return values
}

function readStoredStringList(input: string | null): string[] {
  if (!input) return []
  try {
    const parsed: unknown = JSON.parse(input)
    return readStringList(parsed, 100, 160) ?? []
  } catch {
    return []
  }
}
