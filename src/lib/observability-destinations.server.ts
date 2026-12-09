import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from 'node:crypto'

import { and, count, eq, isNull } from 'drizzle-orm'

import { db } from '#/db'
import { observabilityDestination, workspace } from '#/db/schema'
import { parsePublicWebhookUrl } from '#/lib/observability-webhook-egress.server'
import { ensureDefaultWorkspaceForUser } from '#/lib/workspaces.server'

const supportedDestinationTypes = [
  'arize',
  'braintrust',
  'clickhouse',
  'datadog',
  'grafana',
  'langfuse',
  'langsmith',
  'newrelic',
  'opik',
  'otel-collector',
  'posthog',
  'ramp',
  's3',
  'sentry',
  'snowflake',
  'weave',
  'webhook',
] as const

type DestinationType = (typeof supportedDestinationTypes)[number]
type DestinationRow = typeof observabilityDestination.$inferSelect
type ValidationResult<T> = { value: T } | { error: string }
const deliveryErrorCodes = ['network', 'rejected', 'timeout', 'unknown'] as const
const placeholderSigningSecret =
  /(?:change-?me|example|fixme|pending|placeholder|replace-(?:me|with)|todo|tbd)/i
type ObservabilityDeliveryErrorCode = (typeof deliveryErrorCodes)[number]
type ObservabilityDeliveryStatus = 'delivered' | 'failed'
type NormalizedDestinationInput = Partial<
  typeof observabilityDestination.$inferInsert
> &
  Pick<
    typeof observabilityDestination.$inferInsert,
    | 'encryptedConfig'
    | 'encryptionIv'
    | 'encryptionTag'
    | 'type'
    | 'workspaceId'
  >

export type ObservabilityDestinationInput = {
  api_key_hashes?: unknown
  config?: unknown
  enabled?: unknown
  filter_rules?: unknown
  name?: unknown
  privacy_mode?: unknown
  sampling_rate?: unknown
  type?: unknown
  workspace_id?: unknown
}

export type ObservabilityDestinationUpdateInput = Omit<
  ObservabilityDestinationInput,
  'type' | 'workspace_id'
>

export type ObservabilityDestinationDeliveryInput = {
  destinationId: string
  errorCode?: ObservabilityDeliveryErrorCode
  status: ObservabilityDeliveryStatus
  userId: string
  workspaceId: string
}

/**
 * Persist only the bounded delivery-health projection used by the control
 * plane. Callers must already own the destination identifiers; the update is
 * still scoped by destination, user, workspace, and soft-delete state so a
 * stale or cross-tenant background job cannot mutate another destination.
 */
export async function recordObservabilityDestinationDelivery(
  input: ObservabilityDestinationDeliveryInput,
): Promise<boolean> {
  if (
    typeof input.destinationId !== 'string' ||
    input.destinationId.length === 0 ||
    typeof input.userId !== 'string' ||
    input.userId.length === 0 ||
    typeof input.workspaceId !== 'string' ||
    input.workspaceId.length === 0
  ) {
    throw new TypeError('Delivery health requires destination, user, and workspace ids.')
  }
  if (input.status !== 'delivered' && input.status !== 'failed') {
    throw new TypeError('Unsupported observability delivery status.')
  }
  if (
    input.errorCode !== undefined &&
    !deliveryErrorCodes.includes(input.errorCode)
  ) {
    throw new TypeError('Unsupported observability delivery error code.')
  }
  if (input.status === 'delivered' && input.errorCode !== undefined) {
    throw new TypeError('Successful delivery cannot include an error code.')
  }

  const recordedAt = new Date()
  const rows = await db
    .update(observabilityDestination)
    .set({
      lastDeliveryAt: recordedAt,
      lastDeliveryErrorCode:
        input.status === 'failed' ? input.errorCode ?? 'unknown' : null,
      lastDeliveryStatus: input.status,
    })
    .where(
      and(
        eq(observabilityDestination.id, input.destinationId),
        eq(observabilityDestination.userId, input.userId),
        eq(observabilityDestination.workspaceId, input.workspaceId),
        isNull(observabilityDestination.deletedAt),
      ),
    )
    .returning({ id: observabilityDestination.id })

  return rows.length > 0
}

export async function listOpenRouterObservabilityDestinationsForUser(
  userId: string,
  input: { limit?: number; offset?: number; workspaceId?: string | null } = {},
) {
  const workspaceId =
    input.workspaceId ?? (await ensureDefaultWorkspaceForUser(userId)).id
  const limit = clampInteger(input.limit ?? 50, 1, 100)
  const offset = Math.max(0, input.offset ?? 0)
  const where = and(
    eq(observabilityDestination.userId, userId),
    eq(observabilityDestination.workspaceId, workspaceId),
    isNull(observabilityDestination.deletedAt),
  )
  const [total] = await db
    .select({ value: count() })
    .from(observabilityDestination)
    .where(where)
  const rows = await db
    .select()
    .from(observabilityDestination)
    .where(where)
    .limit(limit)
    .offset(offset)

  return {
    data: rows.map(formatOpenRouterObservabilityDestination),
    has_more: offset + rows.length < (total?.value ?? 0),
    limit,
    offset,
    total_count: total?.value ?? 0,
  }
}

export async function createOpenRouterObservabilityDestinationForUser(
  userId: string,
  input: ObservabilityDestinationInput,
) {
  const normalized = await normalizeDestinationInput(userId, input, {
    requireConfig: true,
    requireName: true,
    requireType: true,
  })

  if ('error' in normalized) {
    return normalized
  }

  const existingOfType = await db
    .select({ value: count() })
    .from(observabilityDestination)
    .where(
      and(
        eq(observabilityDestination.userId, userId),
        eq(observabilityDestination.workspaceId, normalized.value.workspaceId),
        eq(observabilityDestination.type, normalized.value.type),
        isNull(observabilityDestination.deletedAt),
      ),
    )

  if ((existingOfType[0]?.value ?? 0) >= 5) {
    return { error: 'A workspace can have at most 5 destinations per type.' }
  }

  const id = randomUUID()
  const now = new Date()
  await db.insert(observabilityDestination).values({
    ...normalized.value,
    createdAt: now,
    id,
    updatedAt: now,
    userId,
  })

  const row = await getDestinationRowForUser(userId, id)
  return { data: formatOpenRouterObservabilityDestination(row!) }
}

export async function getOpenRouterObservabilityDestinationForUser(
  userId: string,
  id: string,
) {
  const row = await getDestinationRowForUser(userId, id)
  return row ? { data: formatOpenRouterObservabilityDestination(row) } : null
}

export async function updateOpenRouterObservabilityDestinationForUser(
  userId: string,
  id: string,
  input: ObservabilityDestinationUpdateInput,
) {
  const existing = await getDestinationRowForUser(userId, id)

  if (!existing) {
    return null
  }

  const normalized = await normalizeDestinationInput(userId, input, {
    existing,
    requireConfig: false,
    requireName: false,
    requireType: false,
  })

  if ('error' in normalized) {
    return normalized
  }

  await db
    .update(observabilityDestination)
    .set({ ...normalized.value, updatedAt: new Date() })
    .where(
      and(
        eq(observabilityDestination.id, id),
        eq(observabilityDestination.userId, userId),
        isNull(observabilityDestination.deletedAt),
      ),
    )

  const row = await getDestinationRowForUser(userId, id)
  return { data: formatOpenRouterObservabilityDestination(row!) }
}

export async function deleteOpenRouterObservabilityDestinationForUser(
  userId: string,
  id: string,
) {
  const existing = await getDestinationRowForUser(userId, id)

  if (!existing) {
    return null
  }

  await db
    .update(observabilityDestination)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(observabilityDestination.id, id), eq(observabilityDestination.userId, userId)))

  return { deleted: true as const }
}

export type ObservabilityWebhookTarget = {
  apiKeyHashes: Array<string> | null
  headers: Record<string, string>
  id: string
  name: string | null
  privacyMode: boolean
  samplingRatePpm: number
  signingSecret: string | null
  url: string
}

export type ObservabilityOtlpHttpTarget = {
  apiKeyHashes: Array<string> | null
  endpoint: string
  headers: Record<string, string>
  id: string
  name: string | null
  privacyMode: boolean
  samplingRatePpm: number
}

export type ObservabilityDatadogHttpTarget = {
  apiKeyHashes: Array<string> | null
  endpoint: string
  headers: Record<string, string>
  id: string
  name: string | null
  privacyMode: boolean
  samplingRatePpm: number
}

export type ObservabilityNewRelicHttpTarget = {
  apiKeyHashes: Array<string> | null
  endpoint: string
  headers: Record<string, string>
  id: string
  name: string | null
  privacyMode: boolean
  samplingRatePpm: number
}

export type ObservabilityGrafanaHttpTarget = {
  apiKeyHashes: Array<string> | null
  endpoint: string
  headers: Record<string, string>
  id: string
  name: string | null
  privacyMode: boolean
  samplingRatePpm: number
}

export type ObservabilityPosthogHttpTarget = {
  apiKeyHashes: Array<string> | null
  endpoint: string
  id: string
  name: string | null
  privacyMode: boolean
  projectKey: string
  samplingRatePpm: number
}

/**
 * Slice 1 of N runtime delivery: returns enabled `webhook` destinations for a
 * workspace whose workspace-level Broadcast toggle is enabled, with their
 * decrypted endpoint URL (the only config field consumed at runtime so far).
 * Other destination types (datadog, langfuse, s3, ...) have control-plane
 * storage but no delivery adapter yet and are intentionally excluded here.
 * Decryption stays encapsulated in this module so the request path never
 * handles raw secrets.
 */
export async function listEnabledWebhookDestinationsForRuntime(input: {
  userId: string
  workspaceId: string
}): Promise<Array<ObservabilityWebhookTarget>> {
  const rows = await db
    .select({ destination: observabilityDestination })
    .from(observabilityDestination)
    .innerJoin(
      workspace,
      and(
        eq(workspace.id, observabilityDestination.workspaceId),
        eq(workspace.userId, input.userId),
      ),
    )
    .where(
      and(
        eq(observabilityDestination.userId, input.userId),
        eq(observabilityDestination.workspaceId, input.workspaceId),
        eq(observabilityDestination.type, 'webhook'),
        eq(observabilityDestination.enabled, true),
        eq(workspace.isObservabilityBroadcastEnabled, true),
        isNull(observabilityDestination.deletedAt),
      ),
    )

  const targets: Array<ObservabilityWebhookTarget> = []
  for (const { destination: row } of rows) {
    let config: Record<string, unknown>
    try {
      config = decryptSecretJson(row)
    } catch {
      // A destination whose config cannot be decrypted (e.g. rotated key) must
      // not break the request path. Skip it; fail-open is the safe default for
      // best-effort observability.
      continue
    }
    const url = typeof config.url === 'string' ? config.url.trim() : ''
    if (!isDeliverableWebhookUrl(url)) {
      continue
    }
    targets.push({
      apiKeyHashes: parseNullableStringList(row.apiKeyHashes),
      headers: readWebhookHeaders(config.headers),
      id: row.id,
      name: row.name,
      privacyMode: row.privacyMode,
      samplingRatePpm: row.samplingRatePpm,
      signingSecret: readWebhookSigningSecret(config.signing_secret),
      url,
    })
  }
  return targets
}

/**
 * Loads the first non-webhook runtime boundary without performing delivery.
 * Invalid or undecryptable destinations are omitted so observability remains
 * best-effort and cannot break the gateway request path.
 */
export async function listEnabledOtlpHttpDestinationsForRuntime(input: {
  userId: string
  workspaceId: string
}): Promise<Array<ObservabilityOtlpHttpTarget>> {
  const rows = await db
    .select({ destination: observabilityDestination })
    .from(observabilityDestination)
    .innerJoin(
      workspace,
      and(
        eq(workspace.id, observabilityDestination.workspaceId),
        eq(workspace.userId, input.userId),
      ),
    )
    .where(
      and(
        eq(observabilityDestination.userId, input.userId),
        eq(observabilityDestination.workspaceId, input.workspaceId),
        eq(observabilityDestination.type, 'otel-collector'),
        eq(observabilityDestination.enabled, true),
        eq(workspace.isObservabilityBroadcastEnabled, true),
        isNull(observabilityDestination.deletedAt),
      ),
    )

  const targets: Array<ObservabilityOtlpHttpTarget> = []
  for (const { destination: row } of rows) {
    let config: Record<string, unknown>
    try {
      config = decryptSecretJson(row)
    } catch {
      continue
    }
    const endpoint = readOtlpHttpEndpoint(config.endpoint)
    const headers = readOtlpHttpHeaders(config.headers)
    if (!endpoint || !headers) continue

    targets.push({
      apiKeyHashes: parseNullableStringList(row.apiKeyHashes),
      endpoint,
      headers: { ...headers },
      id: row.id,
      name: row.name,
      privacyMode: row.privacyMode,
      samplingRatePpm: row.samplingRatePpm,
    })
  }
  return targets
}

/** Load enabled Datadog HTTP intake targets without exposing their API key. */
export async function listEnabledDatadogHttpDestinationsForRuntime(input: {
  userId: string
  workspaceId: string
}): Promise<Array<ObservabilityDatadogHttpTarget>> {
  const rows = await db
    .select({ destination: observabilityDestination })
    .from(observabilityDestination)
    .innerJoin(
      workspace,
      and(
        eq(workspace.id, observabilityDestination.workspaceId),
        eq(workspace.userId, input.userId),
      ),
    )
    .where(
      and(
        eq(observabilityDestination.userId, input.userId),
        eq(observabilityDestination.workspaceId, input.workspaceId),
        eq(observabilityDestination.type, 'datadog'),
        eq(observabilityDestination.enabled, true),
        eq(workspace.isObservabilityBroadcastEnabled, true),
        isNull(observabilityDestination.deletedAt),
      ),
    )

  const targets: Array<ObservabilityDatadogHttpTarget> = []
  for (const { destination: row } of rows) {
    let config: Record<string, unknown>
    try {
      config = decryptSecretJson(row)
    } catch {
      continue
    }
    const endpoint = readDatadogHttpEndpoint(config.endpoint)
    const headers = readDatadogHttpHeaders(config.headers)
    if (!endpoint || !headers) continue
    targets.push({
      apiKeyHashes: parseNullableStringList(row.apiKeyHashes),
      endpoint,
      headers: { ...headers },
      id: row.id,
      name: row.name,
      privacyMode: row.privacyMode,
      samplingRatePpm: row.samplingRatePpm,
    })
  }
  return targets
}

/** Load enabled New Relic HTTP Logs targets without exposing their API key publicly. */
export async function listEnabledNewRelicHttpDestinationsForRuntime(input: {
  userId: string
  workspaceId: string
}): Promise<Array<ObservabilityNewRelicHttpTarget>> {
  const rows = await db
    .select({ destination: observabilityDestination })
    .from(observabilityDestination)
    .innerJoin(
      workspace,
      and(
        eq(workspace.id, observabilityDestination.workspaceId),
        eq(workspace.userId, input.userId),
      ),
    )
    .where(
      and(
        eq(observabilityDestination.userId, input.userId),
        eq(observabilityDestination.workspaceId, input.workspaceId),
        eq(observabilityDestination.type, 'newrelic'),
        eq(observabilityDestination.enabled, true),
        eq(workspace.isObservabilityBroadcastEnabled, true),
        isNull(observabilityDestination.deletedAt),
      ),
    )

  const targets: Array<ObservabilityNewRelicHttpTarget> = []
  for (const { destination: row } of rows) {
    let config: Record<string, unknown>
    try {
      config = decryptSecretJson(row)
    } catch {
      continue
    }
    const endpoint = readNewRelicHttpEndpoint(config.endpoint)
    const headers = readNewRelicHttpHeaders(config.headers)
    if (!endpoint || !headers) continue
    targets.push({
      // privacyMode controls payload identity, not destination scoping. Keep
      // the configured key filter so a private destination cannot receive
      // events from unrelated API keys.
      apiKeyHashes: parseNullableStringList(row.apiKeyHashes),
      endpoint,
      headers: { ...headers },
      id: row.id,
      name: row.name,
      privacyMode: row.privacyMode,
      samplingRatePpm: row.samplingRatePpm,
    })
  }
  return targets
}

/** Load enabled Grafana Cloud OTLP logs targets without exposing Basic auth. */
export async function listEnabledGrafanaHttpDestinationsForRuntime(input: {
  userId: string
  workspaceId: string
}): Promise<Array<ObservabilityGrafanaHttpTarget>> {
  const rows = await db
    .select({ destination: observabilityDestination })
    .from(observabilityDestination)
    .innerJoin(
      workspace,
      and(
        eq(workspace.id, observabilityDestination.workspaceId),
        eq(workspace.userId, input.userId),
      ),
    )
    .where(
      and(
        eq(observabilityDestination.userId, input.userId),
        eq(observabilityDestination.workspaceId, input.workspaceId),
        eq(observabilityDestination.type, 'grafana'),
        eq(observabilityDestination.enabled, true),
        eq(workspace.isObservabilityBroadcastEnabled, true),
        isNull(observabilityDestination.deletedAt),
      ),
    )

  const targets: Array<ObservabilityGrafanaHttpTarget> = []
  for (const { destination: row } of rows) {
    let config: Record<string, unknown>
    try {
      config = decryptSecretJson(row)
    } catch {
      continue
    }
    const endpoint = readGrafanaHttpEndpoint(config.endpoint)
    const headers = readGrafanaHttpHeaders(config.headers)
    if (!endpoint || !headers) continue
    targets.push({
      // Privacy strips identity from the payload, never the destination scope.
      apiKeyHashes: parseNullableStringList(row.apiKeyHashes),
      endpoint,
      headers: { ...headers },
      id: row.id,
      name: row.name,
      privacyMode: row.privacyMode,
      samplingRatePpm: row.samplingRatePpm,
    })
  }
  return targets
}

/** Load enabled PostHog Cloud batch targets without exposing project keys. */
export async function listEnabledPosthogHttpDestinationsForRuntime(input: {
  userId: string
  workspaceId: string
}): Promise<Array<ObservabilityPosthogHttpTarget>> {
  const rows = await db
    .select({ destination: observabilityDestination })
    .from(observabilityDestination)
    .innerJoin(
      workspace,
      and(
        eq(workspace.id, observabilityDestination.workspaceId),
        eq(workspace.userId, input.userId),
      ),
    )
    .where(
      and(
        eq(observabilityDestination.userId, input.userId),
        eq(observabilityDestination.workspaceId, input.workspaceId),
        eq(observabilityDestination.type, 'posthog'),
        eq(observabilityDestination.enabled, true),
        eq(workspace.isObservabilityBroadcastEnabled, true),
        isNull(observabilityDestination.deletedAt),
      ),
    )

  const targets: Array<ObservabilityPosthogHttpTarget> = []
  for (const { destination: row } of rows) {
    let config: Record<string, unknown>
    try {
      config = decryptSecretJson(row)
    } catch {
      continue
    }
    const endpoint = readPosthogHttpEndpoint(config.endpoint)
    const projectKey = readPosthogProjectKey(config.projectKey)
    if (
      !endpoint ||
      !projectKey ||
      Object.keys(config).length !== 2 ||
      !Object.prototype.hasOwnProperty.call(config, 'endpoint') ||
      !Object.prototype.hasOwnProperty.call(config, 'projectKey')
    ) {
      continue
    }
    targets.push({
      apiKeyHashes: parseNullableStringList(row.apiKeyHashes),
      endpoint,
      id: row.id,
      name: row.name,
      privacyMode: row.privacyMode,
      projectKey,
      samplingRatePpm: row.samplingRatePpm,
    })
  }
  return targets
}

function isDeliverableWebhookUrl(url: string): boolean {
  return parsePublicWebhookUrl(url) !== null
}

function readWebhookHeaders(input: unknown): Record<string, string> {
  if (!isJsonObject(input)) return {}
  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(input)) {
    if (typeof value === 'string') {
      headers[key] = value
    }
  }
  return headers
}

function readWebhookSigningSecret(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const value = input.trim()
  return value.length >= 32 &&
    value.length <= 512 &&
    !placeholderSigningSecret.test(value)
    ? value
    : null
}

function readOtlpHttpEndpoint(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const endpoint = input.trim()
  try {
    const candidate = new URL(endpoint)
    if (candidate.search || candidate.hash) return null
  } catch {
    return null
  }
  const parsed = parsePublicWebhookUrl(endpoint)
  return parsed?.pathname.endsWith('/v1/logs') ? parsed.href : null
}

const forbiddenOtlpHeaderNames = new Set([
  'connection',
  'content-length',
  'expect',
  'host',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
])

function readOtlpHttpHeaders(input: unknown): Record<string, string> | null {
  if (!isJsonObject(input)) return null
  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(input)) {
    const normalizedKey = key.toLowerCase()
    if (
      !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(key) ||
      typeof value !== 'string' ||
      /[\r\n]/.test(value) ||
      forbiddenOtlpHeaderNames.has(normalizedKey) ||
      normalizedKey.startsWith('proxy-')
    ) {
      return null
    }
    headers[key] = value
  }
  return headers
}

function readDatadogHttpEndpoint(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const endpoint = input.trim()
  try {
    const candidate = new URL(endpoint)
    if (candidate.search || candidate.hash) return null
  } catch {
    return null
  }
  const parsed = parsePublicWebhookUrl(endpoint)
  return parsed?.pathname === '/api/v2/logs' &&
    datadogIntakeHosts.has(parsed.hostname.toLowerCase())
    ? parsed.href
    : null
}

const datadogIntakeHosts = new Set([
  'http-intake.logs.ap1.datadoghq.com',
  'http-intake.logs.ap2.datadoghq.com',
  'http-intake.logs.datadoghq.com',
  'http-intake.logs.datadoghq.eu',
  'http-intake.logs.ddog-gov.com',
  'http-intake.logs.us3.datadoghq.com',
  'http-intake.logs.us5.datadoghq.com',
])

function readDatadogHttpHeaders(input: unknown): Record<string, string> | null {
  const headers = readOtlpHttpHeaders(input)
  if (!headers) return null
  const apiKeyEntry = Object.entries(headers).find(
    ([name]) => name.toLowerCase() === 'dd-api-key',
  )
  if (
    !apiKeyEntry ||
    apiKeyEntry[1].trim().length < 16 ||
    apiKeyEntry[1].length > 512 ||
    placeholderSigningSecret.test(apiKeyEntry[1])
  ) {
    return null
  }
  return headers
}

const newRelicLogHosts = new Set([
  'log-api.eu.newrelic.com',
  'log-api.newrelic.com',
])

function readNewRelicHttpEndpoint(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const endpoint = input.trim()
  let candidate: URL
  try {
    candidate = new URL(endpoint)
  } catch {
    return null
  }
  if (
    candidate.protocol !== 'https:' ||
    (candidate.port !== '' && candidate.port !== '443') ||
    candidate.username ||
    candidate.password ||
    candidate.search ||
    candidate.hash ||
    candidate.pathname !== '/log/v1' ||
    !newRelicLogHosts.has(candidate.hostname.toLowerCase())
  ) {
    return null
  }
  return candidate.href
}

function readNewRelicHttpHeaders(input: unknown): Record<string, string> | null {
  const headers = readOtlpHttpHeaders(input)
  if (!headers) return null
  const apiKeyEntries = Object.entries(headers).filter(
    ([name]) => name.toLowerCase() === 'api-key',
  )
  if (
    apiKeyEntries.length !== 1 ||
    apiKeyEntries[0][1].trim().length < 16 ||
    apiKeyEntries[0][1].length > 512 ||
    placeholderSigningSecret.test(apiKeyEntries[0][1])
  ) {
    return null
  }
  return headers
}

function readGrafanaHttpEndpoint(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const endpoint = input.trim()
  if (
    !/^https:\/\/otlp-gateway-prod-[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.grafana\.net(?::443)?\/otlp\/v1\/logs$/.test(
      endpoint,
    )
  ) {
    return null
  }
  let candidate: URL
  try {
    candidate = new URL(endpoint)
  } catch {
    return null
  }
  if (
    candidate.protocol !== 'https:' ||
    (candidate.port !== '' && candidate.port !== '443') ||
    candidate.username ||
    candidate.password ||
    candidate.search ||
    candidate.hash ||
    candidate.pathname !== '/otlp/v1/logs' ||
    !/^otlp-gateway-prod-[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.grafana\.net$/.test(
      candidate.hostname,
    )
  ) {
    return null
  }
  return candidate.href
}

function readGrafanaHttpHeaders(input: unknown): Record<string, string> | null {
  const headers = readOtlpHttpHeaders(input)
  if (!headers) return null
  const authorization = Object.entries(headers).filter(
    ([name]) => name.toLowerCase() === 'authorization',
  )
  if (authorization.length !== 1 || Object.keys(headers).length !== 1) return null
  const value = authorization[0][1].trim()
  const encoded = value.startsWith('Basic ') ? value.slice(6) : ''
  if (
    !encoded ||
    encoded.length > 684 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) ||
    encoded.length % 4 !== 0 ||
    placeholderSigningSecret.test(value)
  ) {
    return null
  }
  try {
    const decoded = Buffer.from(encoded, 'base64').toString('utf8')
    const separator = decoded.indexOf(':')
    if (
      decoded.length < 8 ||
      decoded.length > 512 ||
      separator < 1 ||
      separator === decoded.length - 1 ||
      /[\u0000-\u001f\u007f]/.test(decoded) ||
      placeholderSigningSecret.test(decoded)
    ) {
      return null
    }
  } catch {
    return null
  }
  return { Authorization: `Basic ${encoded}` }
}

const posthogCloudHosts = new Set(['eu.i.posthog.com', 'us.i.posthog.com'])

function readPosthogHttpEndpoint(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const endpoint = input.trim()
  let candidate: URL
  try {
    candidate = new URL(endpoint)
  } catch {
    return null
  }
  if (
    candidate.protocol !== 'https:' ||
    (candidate.port !== '' && candidate.port !== '443') ||
    candidate.username ||
    candidate.password ||
    candidate.search ||
    candidate.hash ||
    candidate.pathname !== '/batch/' ||
    !posthogCloudHosts.has(candidate.hostname.toLowerCase())
  ) {
    return null
  }
  return candidate.href
}

function readPosthogProjectKey(input: unknown): string | null {
  if (typeof input !== 'string' || input !== input.trim()) return null
  return input.length >= 20 &&
    input.length <= 256 &&
    /^phc_[A-Za-z0-9_-]+$/.test(input) &&
    !placeholderSigningSecret.test(input)
    ? input
    : null
}

export function normalizeDestinationConfigForTest(input: unknown) {
  return normalizeJsonObject(input, 'config')
}

export function maskObservabilityConfigForTest(input: Record<string, unknown>) {
  return maskSecrets(input)
}

export function normalizeDestinationCreateInputForTest(
  input: ObservabilityDestinationInput,
) {
  return normalizeDestinationInput('test_user', input, {
    requireConfig: true,
    requireName: true,
    requireType: true,
  })
}

async function normalizeDestinationInput(
  userId: string,
  input: ObservabilityDestinationInput,
  options: {
    existing?: DestinationRow
    requireConfig: boolean
    requireName: boolean
    requireType: boolean
  },
): Promise<ValidationResult<NormalizedDestinationInput>> {
  const value: Partial<typeof observabilityDestination.$inferInsert> = {}

  const type =
    options.existing?.type ?? normalizeDestinationType(input.type, options.requireType)
  if (!type) {
    return { error: 'Unsupported observability destination type.' }
  }
  value.type = type

  if (input.workspace_id !== undefined && typeof input.workspace_id !== 'string') {
    return { error: 'workspace_id must be a string.' }
  }
  value.workspaceId =
    options.existing?.workspaceId ??
    (typeof input.workspace_id === 'string'
      ? input.workspace_id.trim()
      : (await ensureDefaultWorkspaceForUser(userId)).id)

  if (input.name !== undefined) {
    const name = normalizeNullableString(input.name, 100, 'name')
    if ('error' in name) return name
    if (options.requireName && !name.value) {
      return { error: 'name must be a non-empty string.' }
    }
    value.name = name.value
  } else if (options.requireName) {
    // OpenRouter requires destination names during creation so operators can
    // distinguish multiple sinks in dashboards and audit logs.
    return { error: 'name is required.' }
  } else if (!options.existing) {
    value.name = `${type} destination`
  }

  if (input.enabled !== undefined) {
    if (typeof input.enabled !== 'boolean') return { error: 'enabled must be a boolean.' }
    value.enabled = input.enabled
  } else if (!options.existing) {
    value.enabled = true
  }

  if (input.privacy_mode !== undefined) {
    if (typeof input.privacy_mode !== 'boolean') {
      return { error: 'privacy_mode must be a boolean.' }
    }
    value.privacyMode = input.privacy_mode
  } else if (!options.existing) {
    value.privacyMode = false
  }

  if (input.sampling_rate !== undefined) {
    const rate = normalizeSamplingRate(input.sampling_rate)
    if ('error' in rate) return rate
    value.samplingRatePpm = rate.value
  } else if (!options.existing) {
    value.samplingRatePpm = 1_000_000
  }

  if (input.api_key_hashes !== undefined) {
    const hashes = normalizeNullableStringList(input.api_key_hashes, 'api_key_hashes')
    if ('error' in hashes) return hashes
    value.apiKeyHashes = hashes.value === null ? null : JSON.stringify(hashes.value)
  }

  if (input.filter_rules !== undefined) {
    const rules = normalizeNullableJsonObject(input.filter_rules, 'filter_rules')
    if ('error' in rules) return rules
    value.filterRules = rules.value === null ? null : JSON.stringify(rules.value)
  }

  if (input.config !== undefined || options.requireConfig) {
    const config = normalizeJsonObject(input.config, 'config')
    if ('error' in config) return config
    if (type === 'webhook' && !parsePublicWebhookUrl(config.value.url)) {
      return { error: 'Webhook URL must be a public HTTPS endpoint on port 443 without embedded credentials.' }
    }
    if (
      type === 'webhook' &&
      Object.prototype.hasOwnProperty.call(config.value, 'signing_secret')
    ) {
      const signingSecret = readWebhookSigningSecret(config.value.signing_secret)
      if (!signingSecret) {
        return {
          error:
            'Webhook signing_secret must be a non-placeholder string between 32 and 512 characters.',
        }
      }
      config.value.signing_secret = signingSecret
    }
    if (type === 'otel-collector') {
      const endpoint = readOtlpHttpEndpoint(config.value.endpoint)
      const headers = readOtlpHttpHeaders(config.value.headers)
      if (!endpoint) {
        return {
          error:
            'OTLP HTTP endpoint must be a public HTTPS endpoint on port 443 without embedded credentials and ending in /v1/logs.',
        }
      }
      if (!headers) {
        return {
          error:
            'OTLP HTTP headers must be an object with string values and no forbidden transport headers.',
        }
      }
      config.value.endpoint = endpoint
      config.value.headers = { ...headers }
    }
    if (type === 'datadog') {
      const endpoint = readDatadogHttpEndpoint(config.value.endpoint)
      const headers = readDatadogHttpHeaders(config.value.headers)
      if (!endpoint) {
        return {
          error:
            'Datadog endpoint must be a public HTTPS endpoint on port 443 without embedded credentials and ending in /api/v2/logs.',
        }
      }
      if (!headers) {
        return {
          error:
            'Datadog headers must contain a non-placeholder DD-API-KEY and no forbidden transport headers.',
        }
      }
      config.value.endpoint = endpoint
      config.value.headers = { ...headers }
    }
    if (type === 'newrelic') {
      const endpoint = readNewRelicHttpEndpoint(config.value.endpoint)
      const headers = readNewRelicHttpHeaders(config.value.headers)
      if (!endpoint) {
        return {
          error:
            'New Relic endpoint must be HTTPS on port 443 at log-api.newrelic.com or log-api.eu.newrelic.com with the exact path /log/v1.',
        }
      }
      if (!headers) {
        return {
          error:
            'New Relic headers must contain one non-placeholder Api-Key and no forbidden transport headers.',
        }
      }
      config.value.endpoint = endpoint
      config.value.headers = { ...headers }
    }
    if (type === 'grafana') {
      const endpoint = readGrafanaHttpEndpoint(config.value.endpoint)
      const headers = readGrafanaHttpHeaders(config.value.headers)
      if (!endpoint) {
        return {
          error:
            'Grafana endpoint must be HTTPS on port 443 at an official otlp-gateway-prod-*.grafana.net host with the exact path /otlp/v1/logs.',
        }
      }
      if (!headers) {
        return {
          error:
            'Grafana headers must contain exactly one safe Authorization: Basic base64 header.',
        }
      }
      config.value.endpoint = endpoint
      config.value.headers = headers
    }
    if (type === 'posthog') {
      const endpoint = readPosthogHttpEndpoint(config.value.endpoint)
      const projectKey = readPosthogProjectKey(config.value.projectKey)
      if (
        Object.keys(config.value).length !== 2 ||
        !Object.prototype.hasOwnProperty.call(config.value, 'endpoint') ||
        !Object.prototype.hasOwnProperty.call(config.value, 'projectKey')
      ) {
        return { error: 'PostHog config must contain only endpoint and projectKey.' }
      }
      if (!endpoint) {
        return {
          error:
            'PostHog endpoint must be HTTPS on port 443 at us.i.posthog.com or eu.i.posthog.com with the exact path /batch/.',
        }
      }
      if (!projectKey) {
        return {
          error:
            'PostHog projectKey must be a non-placeholder phc_ token between 20 and 256 characters.',
        }
      }
      config.value.endpoint = endpoint
      config.value.projectKey = projectKey
    }
    const encrypted = encryptSecretJson(config.value)
    value.encryptedConfig = encrypted.encrypted
    value.encryptionIv = encrypted.iv
    value.encryptionTag = encrypted.tag
  } else if (options.existing) {
    value.encryptedConfig = options.existing.encryptedConfig
    value.encryptionIv = options.existing.encryptionIv
    value.encryptionTag = options.existing.encryptionTag
  }

  return { value: value as NormalizedDestinationInput }
}

function getDestinationRowForUser(userId: string, id: string) {
  return db
    .select()
    .from(observabilityDestination)
    .where(
      and(
        eq(observabilityDestination.id, id),
        eq(observabilityDestination.userId, userId),
        isNull(observabilityDestination.deletedAt),
      ),
    )
    .limit(1)
    .then((rows) => rows[0] ?? null)
}

function formatOpenRouterObservabilityDestination(row: DestinationRow) {
  return {
    api_key_hashes: parseNullableStringList(row.apiKeyHashes),
    config: maskSecrets(decryptSecretJson(row)),
    created_at: row.createdAt.toISOString(),
    enabled: row.enabled,
    filter_rules: parseNullableJsonObject(row.filterRules),
    id: row.id,
    last_delivery_at: row.lastDeliveryAt?.toISOString() ?? null,
    last_delivery_error_code: row.lastDeliveryErrorCode,
    last_delivery_status: row.lastDeliveryStatus,
    name: row.name,
    privacy_mode: row.privacyMode,
    sampling_rate: row.samplingRatePpm / 1_000_000,
    type: row.type,
    updated_at: row.updatedAt.toISOString(),
    workspace_id: row.workspaceId,
  }
}

function normalizeDestinationType(input: unknown, required: boolean): DestinationType | null {
  if (!required && input === undefined) return null
  return supportedDestinationTypes.find((type) => type === input) ?? null
}

function normalizeSamplingRate(input: unknown): ValidationResult<number> {
  return typeof input === 'number' && Number.isFinite(input) && input >= 0 && input <= 1
    ? { value: Math.round(input * 1_000_000) }
    : { error: 'sampling_rate must be between 0 and 1.' }
}

function normalizeNullableString(
  input: unknown,
  maxLength: number,
  label: string,
): ValidationResult<string | null> {
  if (input === null) return { value: null }
  if (typeof input !== 'string') return { error: `${label} must be a string or null.` }
  const value = input.trim()
  return value.length <= maxLength
    ? { value: value || null }
    : { error: `${label} must be at most ${maxLength} characters.` }
}

function normalizeNullableStringList(
  input: unknown,
  label: string,
): ValidationResult<string[] | null> {
  if (input === null) return { value: null }
  if (
    Array.isArray(input) &&
    input.length >= 1 &&
    input.length <= 100 &&
    input.every((item) => typeof item === 'string' && item.trim().length > 0)
  ) {
    return { value: [...new Set(input.map((item) => item.trim()))] }
  }
  return { error: `${label} must be a non-empty string array or null.` }
}

function normalizeJsonObject(
  input: unknown,
  label: string,
): ValidationResult<Record<string, unknown>> {
  if (!isJsonObject(input)) return { error: `${label} must be an object.` }
  return JSON.stringify(input).length <= 16_384
    ? { value: input }
    : { error: `${label} is too large.` }
}

function normalizeNullableJsonObject(
  input: unknown,
  label: string,
): ValidationResult<Record<string, unknown> | null> {
  if (input === null) return { value: null }
  return normalizeJsonObject(input, label)
}

function isJsonObject(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}

function parseNullableStringList(input: string | null) {
  if (!input) return null
  try {
    const parsed = JSON.parse(input)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function parseNullableJsonObject(input: string | null) {
  if (!input) return null
  try {
    const parsed = JSON.parse(input)
    return isJsonObject(parsed) ? parsed : null
  } catch {
    return null
  }
}

function encryptSecretJson(value: Record<string, unknown>) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', readEncryptionKey(), iv)
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(value), 'utf8'),
    cipher.final(),
  ])
  return {
    encrypted: encrypted.toString('base64url'),
    iv: iv.toString('base64url'),
    tag: cipher.getAuthTag().toString('base64url'),
  }
}

function decryptSecretJson(row: Pick<DestinationRow, 'encryptedConfig' | 'encryptionIv' | 'encryptionTag'>) {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    readEncryptionKey(),
    Buffer.from(row.encryptionIv, 'base64url'),
  )
  decipher.setAuthTag(Buffer.from(row.encryptionTag, 'base64url'))
  const text = Buffer.concat([
    decipher.update(Buffer.from(row.encryptedConfig, 'base64url')),
    decipher.final(),
  ]).toString('utf8')
  const parsed = JSON.parse(text)
  return isJsonObject(parsed) ? parsed : {}
}

function maskSecrets(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => {
      if (key === 'signing_secret' || key === 'projectKey') return [key, '****']
      if (key.toLowerCase() === 'headers' && isJsonObject(entry)) {
        return [
          key,
          Object.fromEntries(Object.keys(entry).map((header) => [header, '****'])),
        ]
      }
      if (isJsonObject(entry)) return [key, maskSecrets(entry)]
      if (Array.isArray(entry)) return [key, entry.map((item) => (isJsonObject(item) ? maskSecrets(item) : item))]
      return [key, isSecretLikeKey(key) && typeof entry === 'string' ? maskSecret(entry) : entry]
    }),
  )
}

function isSecretLikeKey(key: string) {
  return /key|secret|token|password|dsn|credential/i.test(key)
}

function maskSecret(value: string) {
  if (value.length <= 8) return '****'
  return `${value.slice(0, 4)}...${value.slice(-4)}`
}

function readEncryptionKey() {
  return createHash('sha256')
    .update(
      process.env.OBSERVABILITY_ENCRYPTION_KEY ??
        process.env.BYOK_ENCRYPTION_KEY ??
        process.env.BETTER_AUTH_SECRET ??
        'local-development-secret',
    )
    .digest()
}

function clampInteger(value: number, min: number, max: number) {
  return Number.isSafeInteger(value) ? Math.min(max, Math.max(min, value)) : min
}
