import { randomUUID } from 'node:crypto'

import { and, count, desc, eq, ilike, inArray, or } from 'drizzle-orm'

import { db } from '#/db'
import { preset, presetAuditEvent, presetVersion, workspace } from '#/db/schema'
import { readCurrentSession } from '#/lib/session.server'
import { ensureDefaultWorkspaceForUser } from '#/lib/workspaces.server'

type PresetRow = typeof preset.$inferSelect
type PresetVersionRow = typeof presetVersion.$inferSelect
type PresetAuditEventRow = typeof presetAuditEvent.$inferSelect
type JsonPrimitive = boolean | number | string | null
type JsonValue = JsonPrimitive | Array<JsonValue> | { [key: string]: JsonValue }
type JsonObject = { [key: string]: JsonValue }

export type PresetChatRequestInput = Record<string, unknown>

export type PresetDashboardRow = {
  configKeys: Array<string>
  createdAt: string
  designatedVersion: number | null
  id: string
  name: string
  slug: string
  status: string
  systemPromptPreview: string | null
  updatedAt: string
  versionCount: number
  versions: Array<PresetDashboardVersionRow>
  workspaceId: string
}

export type PresetListPage = {
  data: Array<PresetDashboardRow>
  has_more: boolean
  limit: number
  object: 'list'
  offset: number
  total: number
}

export type PresetBulkArchiveResult = {
  archived_ids: Array<string>
  data: Array<PresetDashboardRow>
  not_found_ids: Array<string>
  object: 'list'
}

export type PresetDashboardVersionRow = {
  configKeys: Array<string>
  createdAt: string
  id: string
  isDesignated: boolean
  systemPromptPreview: string | null
  version: number
}

export type PresetDetail = Omit<PresetDashboardRow, 'versions'> & {
  auditEvents: Array<PresetAuditEvent>
  description: string | null
  designatedVersionId: string | null
  versions: Array<PresetDetailVersion>
}

export type PresetAuditEvent = {
  action: string
  actorApiKeyId: string | null
  createdAt: string
  id: string
  metadata: JsonObject | null
  presetVersionId: string | null
}

export type PresetAuditEventPage = {
  data: Array<PresetAuditEvent>
  has_more: boolean
  limit: number
  object: 'list'
  offset: number
  total: number
}

export type PresetDetailVersion = PresetDashboardVersionRow & {
  config: JsonObject
  creatorId: string
  systemPrompt: string | null
  updatedAt: string
}

export type PresetStatusInput = 'active' | 'disabled' | 'archived'
type PresetMutationOptions = { actorApiKeyId?: string | null }
type PresetListInput = {
  limit?: number
  offset?: number
  q?: string
  status?: PresetStatusInput
}

const PRESET_SLUG_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/
const MAX_CONFIG_BYTES = 64 * 1024

const PRESET_CONFIG_FIELDS = new Set([
  'cache_control',
  'background',
  'context_management',
  'debug',
  'frequency_penalty',
  'image_config',
  'include',
  'logit_bias',
  'logprobs',
  'max_completion_tokens',
  'max_output_tokens',
  'max_tool_calls',
  'max_tokens',
  'metadata',
  'modalities',
  'model',
  'models',
  'output_config',
  'parallel_tool_calls',
  'plugins',
  'presence_penalty',
  'prompt_cache_key',
  'provider',
  'reasoning',
  'response_format',
  'route',
  'safety_identifier',
  'seed',
  'service_tier',
  'session_id',
  'speed',
  'stop',
  'stop_sequences',
  'stop_server_tools_when',
  'store',
  'stream_options',
  'temperature',
  'text',
  'thinking',
  'tool_choice',
  'tools',
  'top_k',
  'top_logprobs',
  'top_p',
  'trace',
  'truncation',
  'user',
])

function clampInteger(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) {
    return min
  }

  return Math.min(max, Math.max(min, Math.trunc(value)))
}

function escapeLikePattern(value: string) {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')
}

async function requireUserId() {
  const session = await readCurrentSession()

  if (!session) {
    throw new Response('Unauthorized', { status: 401 })
  }

  return session.user.id
}

export async function listPresetsForCurrentUser() {
  const userId = await requireUserId()
  return listPresetsForUser(userId)
}

export async function getPresetDetailForCurrentUser(id: string) {
  const userId = await requireUserId()
  return getPresetDetailForUser(userId, id)
}

export async function listPresetsForUser(userId: string): Promise<Array<PresetDashboardRow>> {
  const rows = await db
    .select({ preset, version: presetVersion })
    .from(preset)
    .leftJoin(presetVersion, eq(preset.designatedVersionId, presetVersion.id))
    .where(eq(preset.userId, userId))
    .orderBy(desc(preset.updatedAt))

  const versionMap = await getPresetVersionMap(rows.map((row) => row.preset.id))

  return rows.map((row) =>
    formatPresetDashboardRow(
      row.preset,
      row.version,
      versionMap.get(row.preset.id) ?? [],
    ),
  )
}

export async function listPresetPageForUser(
  userId: string,
  input: PresetListInput = {},
): Promise<PresetListPage> {
  const limit = clampInteger(input.limit ?? 50, 1, 100)
  const offset = Math.max(0, input.offset ?? 0)
  const search = input.q?.trim()
  const searchPattern = search ? `%${escapeLikePattern(search)}%` : null
  const whereClause = and(
    eq(preset.userId, userId),
    input.status ? eq(preset.status, input.status) : undefined,
    searchPattern
      ? or(ilike(preset.name, searchPattern), ilike(preset.slug, searchPattern))
      : undefined,
  )

  const [totalRow] = await db
    .select({ value: count() })
    .from(preset)
    .where(whereClause)

  const rows = await db
    .select({ preset, version: presetVersion })
    .from(preset)
    .leftJoin(presetVersion, eq(preset.designatedVersionId, presetVersion.id))
    .where(whereClause)
    .orderBy(desc(preset.updatedAt))
    .limit(limit)
    .offset(offset)

  const versionMap = await getPresetVersionMap(rows.map((row) => row.preset.id))
  const data = rows.map((row) =>
    formatPresetDashboardRow(
      row.preset,
      row.version,
      versionMap.get(row.preset.id) ?? [],
    ),
  )
  const total = totalRow?.value ?? 0

  return {
    data,
    has_more: offset + data.length < total,
    limit,
    object: 'list',
    offset,
    total,
  }
}

export async function getPresetDetailForUser(
  userId: string,
  id: string,
): Promise<PresetDetail | null> {
  const row = await getPresetWithVersionByIdForUser(userId, id)
  if (!row) {
    return null
  }

  const versions = await getPresetVersions(id)
  const auditEvents = await listPresetAuditEventsForUser(userId, id)
  return {
    ...formatPresetDashboardRow(row.preset, row.version, versions),
    auditEvents,
    description: row.preset.description,
    designatedVersionId: row.preset.designatedVersionId,
    versions: versions.map((version) =>
      formatPresetDetailVersion(
        version,
        row.preset.designatedVersionId === version.id,
      ),
    ),
  }
}

export async function setPresetStatusForCurrentUser(
  id: string,
  status: PresetStatusInput,
) {
  const userId = await requireUserId()
  return setPresetStatusForUser(userId, id, status)
}

export async function setDesignatedPresetVersionForCurrentUser(
  id: string,
  versionId: string,
) {
  const userId = await requireUserId()
  return setDesignatedPresetVersionForUser(userId, id, versionId)
}

export async function archivePresetsForUser(
  userId: string,
  ids: Array<string>,
  options: PresetMutationOptions = {},
): Promise<PresetBulkArchiveResult> {
  const uniqueIds = Array.from(new Set(ids))
  const now = new Date()
  const updatedRows = await db
    .update(preset)
    .set({
      status: 'archived',
      statusUpdatedAt: now,
      updatedAt: now,
    })
    .where(and(eq(preset.userId, userId), inArray(preset.id, uniqueIds)))
    .returning()
  const archivedIds = new Set(updatedRows.map((row) => row.id))
  const notFoundIds = uniqueIds.filter((id) => !archivedIds.has(id))

  // Preserve the preset audit chain even for bulk automation. This is more
  // valuable than physical deletion because versions and downstream usage logs
  // can still be explained later.
  await Promise.all(
    updatedRows.map((row) =>
      logPresetAuditEvent({
        action: 'bulk.archive',
        actorApiKeyId: options.actorApiKeyId,
        metadata: { status: 'archived' },
        presetId: row.id,
        userId,
      }),
    ),
  )

  if (updatedRows.length === 0) {
    return {
      archived_ids: [],
      data: [],
      not_found_ids: notFoundIds,
      object: 'list',
    }
  }

  const rows = await db
    .select({ preset, version: presetVersion })
    .from(preset)
    .leftJoin(presetVersion, eq(preset.designatedVersionId, presetVersion.id))
    .where(and(eq(preset.userId, userId), inArray(preset.id, Array.from(archivedIds))))
    .orderBy(desc(preset.updatedAt))
  const versionMap = await getPresetVersionMap(rows.map((row) => row.preset.id))

  return {
    archived_ids: Array.from(archivedIds),
    data: rows.map((row) =>
      formatPresetDashboardRow(
        row.preset,
        row.version,
        versionMap.get(row.preset.id) ?? [],
      ),
    ),
    not_found_ids: notFoundIds,
    object: 'list',
  }
}

export async function setPresetStatusForUser(
  userId: string,
  id: string,
  status: PresetStatusInput,
  options: PresetMutationOptions = {},
) {
  const normalized = normalizePresetStatus(status)
  if ('error' in normalized) {
    return normalized
  }

  const now = new Date()
  const [updated] = await db
    .update(preset)
    .set({
      status: normalized.value,
      statusUpdatedAt: now,
      updatedAt: now,
    })
    .where(and(eq(preset.id, id), eq(preset.userId, userId)))
    .returning()

  if (!updated) {
    return { error: 'Preset not found.' }
  }

  const row = await getPresetWithVersionByIdForUser(userId, updated.id)
  if (!row) {
    return null
  }

  await logPresetAuditEvent({
    action: 'status.update',
    actorApiKeyId: options.actorApiKeyId,
    metadata: { status: normalized.value },
    presetId: updated.id,
    userId,
  })

  const versionMap = await getPresetVersionMap([updated.id])
  return formatPresetDashboardRow(
    row.preset,
    row.version,
    versionMap.get(updated.id) ?? [],
  )
}

export async function setDesignatedPresetVersionForUser(
  userId: string,
  id: string,
  versionId: string,
  options: PresetMutationOptions = {},
) {
  const [ownedVersion] = await db
    .select({ version: presetVersion })
    .from(presetVersion)
    .innerJoin(preset, eq(presetVersion.presetId, preset.id))
    .where(
      and(
        eq(preset.id, id),
        eq(preset.userId, userId),
        eq(presetVersion.id, versionId),
      ),
    )
    .limit(1)

  if (!ownedVersion) {
    return { error: 'Preset version not found.' }
  }

  const now = new Date()
  const [updated] = await db
    .update(preset)
    .set({
      designatedVersionId: ownedVersion.version.id,
      updatedAt: now,
    })
    .where(and(eq(preset.id, id), eq(preset.userId, userId)))
    .returning()

  if (!updated) {
    return { error: 'Preset not found.' }
  }

  const row = await getPresetWithVersionByIdForUser(userId, updated.id)
  if (!row) {
    return null
  }

  await logPresetAuditEvent({
    action: 'version.designate',
    actorApiKeyId: options.actorApiKeyId,
    metadata: { version: ownedVersion.version.version },
    presetId: updated.id,
    presetVersionId: ownedVersion.version.id,
    userId,
  })

  const versionMap = await getPresetVersionMap([updated.id])
  return formatPresetDashboardRow(
    row.preset,
    row.version,
    versionMap.get(updated.id) ?? [],
  )
}

export async function createOpenRouterPresetFromChatRequestForUser(
  userId: string,
  slug: string,
  input: PresetChatRequestInput,
  options: { actorApiKeyId?: string | null } = {},
) {
  const normalizedSlug = normalizePresetSlug(slug)
  if ('error' in normalizedSlug) return normalizedSlug

  if (!isRecord(input)) {
    return { error: 'Request body must be a JSON object.' }
  }

  const workspaceResult = await resolveWorkspaceForPreset(userId, input.workspace_id)
  if ('error' in workspaceResult) return workspaceResult

  const config = normalizePresetConfig(input)
  if ('error' in config) return config

  const systemPrompt = extractSystemPrompt(input)
  if ('error' in systemPrompt) return systemPrompt

  // OpenRouter creates a preset if the slug is new, otherwise appends a new
  // version. Keeping versions immutable gives future rollbacks and audit logs a
  // clean append-only history while `designated_version_id` moves forward.
  const existing = await getPresetRowForUser(userId, normalizedSlug.value)
  const now = new Date()
  const presetId = existing?.id ?? randomUUID()

  if (!existing) {
    await db.insert(preset).values({
      createdAt: now,
      description: null,
      id: presetId,
      name: normalizedSlug.value,
      slug: normalizedSlug.value,
      status: 'active',
      statusUpdatedAt: null,
      updatedAt: now,
      userId,
      workspaceId: workspaceResult.value,
    })
  }

  const nextVersion = await getNextPresetVersion(presetId)
  const versionId = randomUUID()

  await db.insert(presetVersion).values({
    config: JSON.stringify(config.value),
    createdAt: now,
    creatorId: userId,
    id: versionId,
    presetId,
    systemPrompt: systemPrompt.value,
    updatedAt: now,
    version: nextVersion,
  })

  await db
    .update(preset)
    .set({
      designatedVersionId: versionId,
      updatedAt: now,
      workspaceId: workspaceResult.value,
    })
    .where(and(eq(preset.id, presetId), eq(preset.userId, userId)))

  await logPresetAuditEvent({
    action: existing ? 'version.create' : 'create',
    actorApiKeyId: options.actorApiKeyId,
    metadata: {
      configKeys: Object.keys(config.value).sort(),
      slug: normalizedSlug.value,
      version: nextVersion,
    },
    presetId,
    presetVersionId: versionId,
    userId,
  })

  const row = await getPresetWithVersionForUser(userId, normalizedSlug.value)
  return { data: formatPresetWithDesignatedVersion(row!.preset, row!.version) }
}

export type PresetCreateInput = {
  config?: PresetChatRequestInput
  description?: string | null
  name?: string | null
  slug: string
  systemPrompt?: string | null
  workspaceId?: string | null
}

// Session-facing preset create used by the dashboard "New Preset" form. It
// mirrors createOpenRouterPresetFromChatRequestForUser (append-only versions,
// audit log) but accepts an explicit name/description/system prompt instead of
// a full OpenRouter chat request body.
export async function createPresetForUser(
  userId: string,
  input: PresetCreateInput,
  options: PresetMutationOptions = {},
) {
  const normalizedSlug = normalizePresetSlug(input.slug ?? '')
  if ('error' in normalizedSlug) return normalizedSlug

  const workspaceResult = await resolveWorkspaceForPreset(
    userId,
    input.workspaceId ?? undefined,
  )
  if ('error' in workspaceResult) return workspaceResult

  const config = normalizePresetConfig(isRecord(input.config) ? input.config : {})
  if ('error' in config) return config

  let systemPrompt: string | null = null
  if (typeof input.systemPrompt === 'string' && input.systemPrompt.trim()) {
    systemPrompt = input.systemPrompt
  } else {
    const extracted = extractSystemPrompt(isRecord(input.config) ? input.config : {})
    if ('error' in extracted) return extracted
    systemPrompt = extracted.value
  }

  const name =
    typeof input.name === 'string' && input.name.trim()
      ? input.name.trim()
      : normalizedSlug.value
  const description =
    typeof input.description === 'string' && input.description.trim()
      ? input.description.trim()
      : null

  const existing = await getPresetRowForUser(userId, normalizedSlug.value)
  const now = new Date()
  const presetId = existing?.id ?? randomUUID()

  if (!existing) {
    await db.insert(preset).values({
      createdAt: now,
      description,
      id: presetId,
      name,
      slug: normalizedSlug.value,
      status: 'active',
      statusUpdatedAt: null,
      updatedAt: now,
      userId,
      workspaceId: workspaceResult.value,
    })
  }

  const nextVersion = await getNextPresetVersion(presetId)
  const versionId = randomUUID()

  await db.insert(presetVersion).values({
    config: JSON.stringify(config.value),
    createdAt: now,
    creatorId: userId,
    id: versionId,
    presetId,
    systemPrompt,
    updatedAt: now,
    version: nextVersion,
  })

  await db
    .update(preset)
    .set({
      description,
      designatedVersionId: versionId,
      name,
      updatedAt: now,
      workspaceId: workspaceResult.value,
    })
    .where(and(eq(preset.id, presetId), eq(preset.userId, userId)))

  await logPresetAuditEvent({
    action: existing ? 'version.create' : 'create',
    actorApiKeyId: options.actorApiKeyId,
    metadata: {
      configKeys: Object.keys(config.value).sort(),
      slug: normalizedSlug.value,
      version: nextVersion,
    },
    presetId,
    presetVersionId: versionId,
    userId,
  })

  const row = await getPresetWithVersionForUser(userId, normalizedSlug.value)
  return { data: formatPresetWithDesignatedVersion(row!.preset, row!.version) }
}

export async function listPresetAuditEventsForUser(
  userId: string,
  presetId?: string,
): Promise<Array<PresetAuditEvent>> {
  const filters = [eq(presetAuditEvent.userId, userId)]
  if (presetId) {
    filters.push(eq(presetAuditEvent.presetId, presetId))
  }

  const rows = await db
    .select()
    .from(presetAuditEvent)
    .where(and(...filters))
    .orderBy(desc(presetAuditEvent.createdAt))
    .limit(presetId ? 25 : 50)

  return rows.map(formatPresetAuditEvent)
}

export async function listPresetAuditEventPageForUser(
  userId: string,
  input: { action?: string; limit?: number; offset?: number; presetId?: string } = {},
): Promise<PresetAuditEventPage> {
  const limit = clampInteger(input.limit ?? (input.presetId ? 25 : 50), 1, 100)
  const offset = Math.max(0, input.offset ?? 0)
  const whereClause = and(
    eq(presetAuditEvent.userId, userId),
    input.presetId ? eq(presetAuditEvent.presetId, input.presetId) : undefined,
    input.action ? eq(presetAuditEvent.action, input.action) : undefined,
  )

  const [totalRow] = await db
    .select({ value: count() })
    .from(presetAuditEvent)
    .where(whereClause)
  const rows = await db
    .select()
    .from(presetAuditEvent)
    .where(whereClause)
    .orderBy(desc(presetAuditEvent.createdAt))
    .limit(limit)
    .offset(offset)
  const data = rows.map(formatPresetAuditEvent)
  const total = totalRow?.value ?? 0

  return {
    data,
    has_more: offset + data.length < total,
    limit,
    object: 'list',
    offset,
    total,
  }
}

export async function logPresetAuditEvent(input: {
  action: string
  actorApiKeyId?: string | null
  metadata?: Record<string, unknown>
  presetId?: string | null
  presetVersionId?: string | null
  userId: string
}) {
  await db.insert(presetAuditEvent).values({
    action: input.action,
    actorApiKeyId: input.actorApiKeyId ?? null,
    id: randomUUID(),
    metadata: input.metadata ? JSON.stringify(input.metadata) : null,
    presetId: input.presetId ?? null,
    presetVersionId: input.presetVersionId ?? null,
    userId: input.userId,
  })
}

export function normalizePresetConfigForTest(input: PresetChatRequestInput) {
  return normalizePresetConfig(input)
}

export function extractSystemPromptForTest(input: unknown) {
  return extractSystemPromptFromMessages(input)
}

export function extractPresetSystemPromptForTest(input: PresetChatRequestInput) {
  return extractSystemPrompt(input)
}

export function normalizePresetStatusForTest(input: unknown) {
  return normalizePresetStatus(input)
}

export function previewSystemPromptForTest(input: string | null) {
  return previewSystemPrompt(input)
}

function normalizePresetStatus(input: unknown):
  | { value: PresetStatusInput }
  | { error: string } {
  if (input === 'inactive') {
    return { value: 'disabled' }
  }

  return input === 'active' || input === 'disabled' || input === 'archived'
    ? { value: input }
    : { error: 'Preset status must be active, disabled, or archived.' }
}

function normalizePresetConfig(input: PresetChatRequestInput) {
  const config: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(input)) {
    if (!PRESET_CONFIG_FIELDS.has(key) || value === undefined) {
      continue
    }

    const normalized = normalizeJsonValue(value)
    if ('error' in normalized) {
      return { error: `${key} must be JSON-serializable.` }
    }
    config[key] = normalized.value
  }

  const serialized = JSON.stringify(config)
  if (Buffer.byteLength(serialized, 'utf8') > MAX_CONFIG_BYTES) {
    return { error: 'Preset config is too large.' }
  }

  return { value: config }
}

function extractSystemPrompt(input: PresetChatRequestInput) {
  const messagePrompt = extractSystemPromptFromMessages(input.messages)
  if ('error' in messagePrompt || messagePrompt.value) {
    return messagePrompt
  }

  // The Responses API often carries the reusable instruction text in
  // `instructions` instead of a system message. Persisting it as the preset
  // system prompt keeps preset behaviour consistent across OpenRouter surfaces.
  if (typeof input.instructions === 'string' && input.instructions.trim()) {
    return { value: input.instructions }
  }

  if (typeof input.system === 'string' && input.system.trim()) {
    return { value: input.system }
  }

  return { value: null }
}

function extractSystemPromptFromMessages(input: unknown) {
  if (input === undefined || input === null) {
    return { value: null }
  }

  if (!Array.isArray(input)) {
    return { error: 'messages must be an array when provided.' }
  }

  const prompts: Array<string> = []
  for (const message of input) {
    if (!isRecord(message) || message.role !== 'system') {
      continue
    }

    const text = messageContentToText(message.content)
    if ('error' in text) return text
    if (text.value) prompts.push(text.value)
  }

  return { value: prompts.length > 0 ? prompts.join('\n\n') : null }
}

function messageContentToText(input: unknown): { value: string } | { error: string } {
  if (typeof input === 'string') {
    return { value: input }
  }

  if (Array.isArray(input)) {
    const parts: Array<string> = []
    for (const part of input) {
      if (isRecord(part) && part.type === 'text' && typeof part.text === 'string') {
        parts.push(part.text)
      }
    }
    return { value: parts.join('\n') }
  }

  if (input === null || input === undefined) {
    return { value: '' }
  }

  return { error: 'system message content must be a string or text parts.' }
}

async function resolveWorkspaceForPreset(userId: string, input: unknown) {
  if (input === undefined || input === null) {
    return { value: (await ensureDefaultWorkspaceForUser(userId)).id }
  }

  if (typeof input !== 'string' || !input.trim()) {
    return { error: 'workspace_id must be a non-empty string.' }
  }

  const [row] = await db
    .select({ id: workspace.id })
    .from(workspace)
    .where(and(eq(workspace.id, input.trim()), eq(workspace.userId, userId)))
    .limit(1)

  return row ? { value: row.id } : { error: 'Workspace not found.' }
}

async function getPresetRowForUser(userId: string, slug: string) {
  const [row] = await db
    .select()
    .from(preset)
    .where(and(eq(preset.userId, userId), eq(preset.slug, slug)))
    .limit(1)

  return row ?? null
}

async function getPresetWithVersionForUser(userId: string, slug: string) {
  const [row] = await db
    .select({ preset, version: presetVersion })
    .from(preset)
    .leftJoin(presetVersion, eq(preset.designatedVersionId, presetVersion.id))
    .where(and(eq(preset.userId, userId), eq(preset.slug, slug)))
    .limit(1)

  return row && row.version ? { preset: row.preset, version: row.version } : null
}

async function getPresetWithVersionByIdForUser(userId: string, id: string) {
  const [row] = await db
    .select({ preset, version: presetVersion })
    .from(preset)
    .leftJoin(presetVersion, eq(preset.designatedVersionId, presetVersion.id))
    .where(and(eq(preset.userId, userId), eq(preset.id, id)))
    .limit(1)

  return row ? { preset: row.preset, version: row.version } : null
}

async function getPresetVersionMap(presetIds: Array<string>) {
  if (presetIds.length === 0) {
    return new Map<string, Array<PresetVersionRow>>()
  }

  const versions = await db
    .select()
    .from(presetVersion)
    .where(inArray(presetVersion.presetId, presetIds))
    .orderBy(desc(presetVersion.version))

  const map = new Map<string, Array<PresetVersionRow>>()
  for (const version of versions) {
    const existing = map.get(version.presetId) ?? []
    existing.push(version)
    map.set(version.presetId, existing)
  }

  return map
}

async function getPresetVersions(presetId: string) {
  return db
    .select()
    .from(presetVersion)
    .where(eq(presetVersion.presetId, presetId))
    .orderBy(desc(presetVersion.version))
}

async function getNextPresetVersion(presetId: string) {
  const [latest] = await db
    .select({ version: presetVersion.version })
    .from(presetVersion)
    .where(eq(presetVersion.presetId, presetId))
    .orderBy(desc(presetVersion.version))
    .limit(1)

  return (latest?.version ?? 0) + 1
}

function formatPresetWithDesignatedVersion(
  row: PresetRow,
  version: PresetVersionRow,
) {
  return {
    created_at: row.createdAt.toISOString(),
    creator_user_id: row.userId,
    description: row.description,
    designated_version: {
      config: parseJsonObject(version.config),
      created_at: version.createdAt.toISOString(),
      creator_id: version.creatorId,
      id: version.id,
      preset_id: version.presetId,
      system_prompt: version.systemPrompt,
      updated_at: version.updatedAt.toISOString(),
      version: version.version,
    },
    designated_version_id: row.designatedVersionId,
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    status_updated_at: row.statusUpdatedAt?.toISOString() ?? null,
    updated_at: row.updatedAt.toISOString(),
    workspace_id: row.workspaceId,
  }
}

function formatPresetDashboardRow(
  row: PresetRow,
  version: PresetVersionRow | null,
  versions: Array<PresetVersionRow> = [],
): PresetDashboardRow {
  const config = version ? parseJsonObject(version.config) : {}

  return {
    configKeys: Object.keys(config).sort(),
    createdAt: row.createdAt.toISOString(),
    designatedVersion: version?.version ?? null,
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    systemPromptPreview: previewSystemPrompt(version?.systemPrompt ?? null),
    updatedAt: row.updatedAt.toISOString(),
    versionCount: versions.length,
    versions: versions.map((presetVersionRow) =>
      formatPresetDashboardVersionRow(
        presetVersionRow,
        row.designatedVersionId === presetVersionRow.id,
      ),
    ),
    workspaceId: row.workspaceId,
  }
}

function formatPresetDashboardVersionRow(
  row: PresetVersionRow,
  isDesignated: boolean,
): PresetDashboardVersionRow {
  return {
    configKeys: Object.keys(parseJsonObject(row.config)).sort(),
    createdAt: row.createdAt.toISOString(),
    id: row.id,
    isDesignated,
    systemPromptPreview: previewSystemPrompt(row.systemPrompt),
    version: row.version,
  }
}

function formatPresetDetailVersion(
  row: PresetVersionRow,
  isDesignated: boolean,
): PresetDetailVersion {
  return {
    ...formatPresetDashboardVersionRow(row, isDesignated),
    config: parseJsonObject(row.config),
    creatorId: row.creatorId ?? '',
    systemPrompt: row.systemPrompt,
    updatedAt: row.updatedAt.toISOString(),
  }
}

function formatPresetAuditEvent(row: PresetAuditEventRow): PresetAuditEvent {
  return {
    action: row.action,
    actorApiKeyId: row.actorApiKeyId,
    createdAt: row.createdAt.toISOString(),
    id: row.id,
    metadata: row.metadata ? parseJsonObject(row.metadata) : null,
    presetVersionId: row.presetVersionId,
  }
}

function previewSystemPrompt(input: string | null) {
  if (!input) {
    return null
  }

  const compact = input.replace(/\s+/g, ' ').trim()
  return compact.length > 160 ? `${compact.slice(0, 157)}...` : compact
}

function normalizePresetSlug(input: string) {
  const value = input.trim()

  if (!PRESET_SLUG_PATTERN.test(value)) {
    return {
      error:
        'Preset slug must be URL-safe and use letters, numbers, dots, underscores, or hyphens.',
    }
  }

  return { value }
}

function normalizeJsonValue(input: unknown): { value: JsonValue } | { error: string } {
  if (input === undefined || typeof input === 'function' || typeof input === 'symbol') {
    return { error: 'invalid_json_value' }
  }

  try {
    return { value: toJsonValue(JSON.parse(JSON.stringify(input)) as unknown) }
  } catch {
    return { error: 'invalid_json_value' }
  }
}

function parseJsonObject(input: string): JsonObject {
  try {
    const parsed = JSON.parse(input) as unknown
    return isRecord(parsed) ? toJsonObject(parsed) : {}
  } catch {
    return {}
  }
}

function isRecord(value: unknown): value is { [key: string]: unknown } {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function toJsonObject(value: { [key: string]: unknown }): JsonObject {
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, toJsonValue(child)]),
  )
}

function toJsonValue(value: unknown): JsonValue {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'string'
  ) {
    return value
  }

  if (Array.isArray(value)) {
    return value.map(toJsonValue)
  }

  if (isRecord(value)) {
    return toJsonObject(value)
  }

  return null
}
