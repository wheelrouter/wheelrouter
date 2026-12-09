import { randomUUID } from 'node:crypto'

import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm'

import { db } from '#/db'
import { providerIncident } from '#/db/schema'
import { gatewayProviders } from '#/lib/ai/providers'

export type ProviderIncidentInput = {
  body?: unknown
  provider?: unknown
  resolved_at?: unknown
  severity?: unknown
  source?: unknown
  started_at?: unknown
  title?: unknown
}

export type ProviderIncidentUpdateInput = Partial<ProviderIncidentInput>

export type ProviderIncidentValidationError =
  | 'invalid_body'
  | 'invalid_incident_timeline'
  | 'invalid_provider'
  | 'invalid_resolved_at'
  | 'invalid_severity'
  | 'invalid_source'
  | 'invalid_started_at'
  | 'invalid_title'

export type ProviderIncidentStatus = 'active' | 'resolved'

export type ProviderIncidentResponse = {
  body: string
  created_at: string
  id: string
  provider: string
  resolved_at: string | null
  severity: string
  source: string
  started_at: string
  status: ProviderIncidentStatus
  title: string
  updated_at: string
}

export type ProviderIncidentListResponse = {
  object: 'list'
  data: Array<ProviderIncidentResponse>
  filters: {
    provider: string | null
    severity: string | null
    status: ProviderIncidentStatus | null
  }
  has_more: boolean
  limit: number
  offset: number
  total: number
}

const PUBLIC_INCIDENT_SEVERITIES = new Set(['healthy', 'ready', 'slow', 'degraded'])
const PUBLIC_INCIDENT_PROVIDERS = new Set([
  'gateway',
  ...gatewayProviders.map((provider) => provider.id),
])

// Keep pagination limits as an exported contract so future admin UI, docs,
// and SDK helpers can share the same defaults instead of duplicating numbers.
export const PROVIDER_INCIDENT_LIST_LIMITS = {
  default: 50,
  max: 100,
} as const

export async function listProviderIncidentsForOperator(input?: {
  limit?: number
  offset?: number
  provider?: string
  severity?: string
  status?: string
}): Promise<ProviderIncidentListResponse> {
  const limit = clampListLimit(input?.limit)
  const offset = Math.max(0, input?.offset ?? 0)
  const filters = [
    input?.provider && PUBLIC_INCIDENT_PROVIDERS.has(input.provider)
      ? eq(providerIncident.provider, input.provider)
      : undefined,
    input?.severity && PUBLIC_INCIDENT_SEVERITIES.has(input.severity)
      ? eq(providerIncident.severity, input.severity)
      : undefined,
    input?.status === 'active'
      ? isNull(providerIncident.resolvedAt)
      : input?.status === 'resolved'
        ? isNotNull(providerIncident.resolvedAt)
        : undefined,
  ].filter((filter) => filter !== undefined)

  const where = filters.length > 0 ? and(...filters) : undefined
  // Keep list filters narrow and registry-backed. Unknown values are ignored
  // instead of failing the dashboard, while mutation APIs stay strict.
  const listQuery = db
    .select()
    .from(providerIncident)
  const countQuery = db
    .select({ total: sql<number>`count(*)::int` })
    .from(providerIncident)

  const [rows, countRows] = await Promise.all([
    (where ? listQuery.where(where) : listQuery)
      // Operators usually need active incidents first, followed by the newest
      // resolved history. Keep this order consistent with the public page.
      .orderBy(
        sql`case when ${providerIncident.resolvedAt} is null then 0 else 1 end`,
        desc(providerIncident.startedAt),
      )
      .limit(limit)
      .offset(offset),
    where ? countQuery.where(where) : countQuery,
  ])

  const total = countRows[0]?.total ?? 0

  return {
    object: 'list',
    data: rows.map(toProviderIncidentResponse),
    filters: {
      provider:
        input?.provider && PUBLIC_INCIDENT_PROVIDERS.has(input.provider)
          ? input.provider
          : null,
      severity:
        input?.severity && PUBLIC_INCIDENT_SEVERITIES.has(input.severity)
          ? input.severity
          : null,
      status:
        input?.status === 'active' || input?.status === 'resolved'
          ? input.status
          : null,
    },
    has_more: offset + rows.length < total,
    limit,
    offset,
    total,
  }
}

export async function createProviderIncidentForOperator(input: ProviderIncidentInput) {
  const normalized = normalizeProviderIncidentInput(input, { partial: false })
  if ('error' in normalized) return normalized

  const now = new Date()
  const value = normalized.value
  const row = {
    body: value.body!,
    createdAt: now,
    id: randomUUID(),
    provider: value.provider!,
    resolvedAt: value.resolvedAt ?? null,
    severity: value.severity!,
    source: value.source!,
    startedAt: value.startedAt!,
    title: value.title!,
    updatedAt: now,
  }

  await db.insert(providerIncident).values(row)

  return toProviderIncidentResponse(row)
}

export async function getProviderIncidentForOperator(id: string) {
  const [row] = await db
    .select()
    .from(providerIncident)
    .where(eq(providerIncident.id, id))
    .limit(1)

  return row ? toProviderIncidentResponse(row) : null
}

export async function updateProviderIncidentForOperator(
  id: string,
  input: ProviderIncidentUpdateInput,
) {
  const normalized = normalizeProviderIncidentInput(input, { partial: true })
  if ('error' in normalized) return normalized

  const [existing] = await db
    .select({
      resolvedAt: providerIncident.resolvedAt,
      startedAt: providerIncident.startedAt,
    })
    .from(providerIncident)
    .where(eq(providerIncident.id, id))
    .limit(1)

  if (!existing) {
    return null
  }

  const nextStartedAt = normalized.value.startedAt ?? existing.startedAt
  const nextResolvedAt =
    'resolvedAt' in normalized.value
      ? normalized.value.resolvedAt
      : existing.resolvedAt

  // PATCH can update only one side of the timeline. Compare the merged state
  // against the stored row so partial updates cannot create impossible history.
  if (!isValidIncidentTimeline(nextStartedAt, nextResolvedAt ?? null)) {
    return { error: 'invalid_incident_timeline' as const }
  }

  const [row] = await db
    .update(providerIncident)
    .set({
      ...normalized.value,
      updatedAt: new Date(),
    })
    .where(eq(providerIncident.id, id))
    .returning()

  return row ? toProviderIncidentResponse(row) : null
}

export async function deleteProviderIncidentForOperator(id: string) {
  const [row] = await db
    .delete(providerIncident)
    .where(eq(providerIncident.id, id))
    .returning({ id: providerIncident.id })

  return row ? { deleted: true, id: row.id } : null
}

export async function resolveProviderIncidentForOperator(id: string) {
  const [row] = await db
    .update(providerIncident)
    .set({
      resolvedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(providerIncident.id, id), isNull(providerIncident.resolvedAt)))
    .returning()

  return row ? toProviderIncidentResponse(row) : null
}

function normalizeProviderIncidentInput(
  input: ProviderIncidentInput,
  options: { partial: boolean },
) {
  const value: {
    body?: string
    provider?: string
    resolvedAt?: Date | null
    severity?: string
    source?: string
    startedAt?: Date
    title?: string
  } = {}

  if ('provider' in input || !options.partial) {
    const provider = readBoundedString(input.provider, 120)
    // Incidents are public-facing operational records. Keep provider ids tied
    // to the registry so status history, provider pages, and future admin UI
    // can join the same value without fuzzy matching.
    if (!provider || !PUBLIC_INCIDENT_PROVIDERS.has(provider)) {
      return { error: 'invalid_provider' as const }
    }
    value.provider = provider
  }

  if ('severity' in input || !options.partial) {
    if (typeof input.severity !== 'string' || !PUBLIC_INCIDENT_SEVERITIES.has(input.severity)) {
      return { error: 'invalid_severity' as const }
    }
    value.severity = input.severity
  }

  if ('title' in input || !options.partial) {
    const title = readBoundedString(input.title, 160)
    if (!title) return { error: 'invalid_title' as const }
    value.title = title
  }

  if ('body' in input || !options.partial) {
    const body = readBoundedString(input.body, 2_000)
    if (!body) return { error: 'invalid_body' as const }
    value.body = body
  }

  if ('source' in input) {
    const source = readBoundedString(input.source, 80)
    if (!source) return { error: 'invalid_source' as const }
    value.source = source
  } else if (!options.partial) {
    value.source = 'manual'
  }

  if ('started_at' in input || !options.partial) {
    const startedAt =
      input.started_at === undefined ? new Date() : readOptionalDate(input.started_at)
    if (!startedAt) return { error: 'invalid_started_at' as const }
    value.startedAt = startedAt
  }

  if ('resolved_at' in input) {
    if (input.resolved_at === null) {
      value.resolvedAt = null
    } else {
      const resolvedAt = readOptionalDate(input.resolved_at)
      if (!resolvedAt) return { error: 'invalid_resolved_at' as const }
      value.resolvedAt = resolvedAt
    }
  }

  if (!isValidIncidentTimeline(value.startedAt, value.resolvedAt ?? null)) {
    return { error: 'invalid_incident_timeline' as const }
  }

  return { value }
}

function readBoundedString(input: unknown, maxLength: number) {
  if (typeof input !== 'string') return null
  const value = input.trim()
  return value.length > 0 && value.length <= maxLength ? value : null
}

function readOptionalDate(input: unknown) {
  if (input === undefined) return null
  if (typeof input !== 'string') return null
  const date = new Date(input)
  return Number.isNaN(date.getTime()) ? null : date
}

function isValidIncidentTimeline(startedAt?: Date, resolvedAt?: Date | null) {
  return !startedAt || !resolvedAt || resolvedAt.getTime() >= startedAt.getTime()
}

function clampListLimit(input: number | undefined) {
  if (input === undefined || !Number.isSafeInteger(input) || input <= 0) {
    return PROVIDER_INCIDENT_LIST_LIMITS.default
  }

  return Math.min(input, PROVIDER_INCIDENT_LIST_LIMITS.max)
}

function toProviderIncidentResponse(
  row: typeof providerIncident.$inferSelect,
): ProviderIncidentResponse {
  const status = row.resolvedAt ? 'resolved' : 'active'

  return {
    id: row.id,
    provider: row.provider,
    severity: row.severity,
    status,
    title: row.title,
    body: row.body,
    source: row.source,
    started_at: row.startedAt.toISOString(),
    resolved_at: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  }
}
