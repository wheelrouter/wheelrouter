import { randomUUID } from 'node:crypto'

import { and, desc, eq, inArray } from 'drizzle-orm'

import { db } from '#/db'
import { fusionRun } from '#/db/schema'

export const FUSION_RUN_HISTORY_LIMIT = 30
export const FUSION_RUN_JSON_BYTES_MAX = 256 * 1024

const presets = new Set(['quality', 'budget', 'fast', 'custom'])
const statuses = new Set(['completed', 'degraded'])

export type FusionRunPreset = 'quality' | 'budget' | 'fast' | 'custom'
export type FusionRunStatus = 'completed' | 'degraded'
export type FusionRunDegradationReason = 'judge_failed' | null

export type FusionPersistedResult = {
  content: string
  evidence: FusionPersistedEvidence | null
  error: string | null
  model: string
  pending: false
  recovery: FusionPersistedRecovery | null
}

export type FusionPersistedEvidence = {
  cacheSourceId: string | null
  generationId: string | null
  model: string | null
  provider: string | null
  providerRequestId: string | null
  providerResponseId: string | null
  statusCode: number | null
  upstreamModel: string | null
  usage: {
    completionTokens: number | null
    costMicroUsd: number | null
    isByok: boolean
    promptTokens: number | null
    totalTokens: number | null
  } | null
}

export type FusionPersistedRecovery = {
  body: string
  kind: 'auth' | 'credits' | 'model' | 'provider' | 'rate_limit' | 'unknown'
}

export type FusionRunCreateInput = {
  candidates?: unknown
  degradationReason?: unknown
  fused?: unknown
  fuserModel?: unknown
  preset?: unknown
  prompt?: unknown
  selectedModels?: unknown
  status?: unknown
  userId?: unknown
  workspaceId?: unknown
}

export type FusionRunValidationError =
  | 'invalid_candidates'
  | 'invalid_degradation_reason'
  | 'invalid_fused_result'
  | 'invalid_fuser_model'
  | 'invalid_json_size'
  | 'invalid_preset'
  | 'invalid_prompt'
  | 'invalid_scope'
  | 'invalid_selected_models'
  | 'invalid_status'

export type FusionRunRecord = {
  candidates: FusionPersistedResult[]
  createdAt: Date
  degradationReason: FusionRunDegradationReason
  fused: FusionPersistedResult
  fuserModel: string
  id: string
  preset: FusionRunPreset
  prompt: string
  selectedModels: string[]
  status: FusionRunStatus
  updatedAt: Date
  userId: string
  workspaceId: string
}

export async function createFusionRunForUser(input: FusionRunCreateInput) {
  const normalized = normalizeCreateInput(input)
  if ('error' in normalized) return normalized

  const now = new Date()
  const value = normalized.value
  const [row] = await db.insert(fusionRun).values({
    candidatesJson: JSON.stringify(value.candidates),
    createdAt: now,
    degradationReason: value.degradationReason,
    fusedJson: JSON.stringify(value.fused),
    fuserModel: value.fuserModel,
    id: randomUUID(),
    preset: value.preset,
    prompt: value.prompt,
    selectedModels: JSON.stringify(value.selectedModels),
    status: value.status,
    updatedAt: now,
    userId: value.userId,
    workspaceId: value.workspaceId,
  }).returning()
  if (!row) return null

  const staleRows = await db.select({ id: fusionRun.id })
    .from(fusionRun)
    .where(and(
      eq(fusionRun.userId, value.userId),
      eq(fusionRun.workspaceId, value.workspaceId),
    ))
    .orderBy(desc(fusionRun.updatedAt), desc(fusionRun.createdAt), desc(fusionRun.id))
    .offset(FUSION_RUN_HISTORY_LIMIT)
  const staleIds = staleRows.map(({ id }) => id)
  if (staleIds.length > 0) {
    await db.delete(fusionRun).where(and(
      eq(fusionRun.userId, value.userId),
      eq(fusionRun.workspaceId, value.workspaceId),
      inArray(fusionRun.id, staleIds),
    ))
  }

  return parseStoredRow(row)
}

export async function listFusionRunsForUser(input: {
  userId: string
  workspaceId: string
}): Promise<FusionRunRecord[]> {
  if (!validScope(input.userId, input.workspaceId)) return []
  const rows = await db.select().from(fusionRun).where(and(
    eq(fusionRun.userId, input.userId),
    eq(fusionRun.workspaceId, input.workspaceId),
  )).orderBy(desc(fusionRun.updatedAt), desc(fusionRun.createdAt), desc(fusionRun.id))
    .limit(FUSION_RUN_HISTORY_LIMIT)
  return rows.flatMap((row) => {
    const parsed = parseStoredRow(row)
    return parsed ? [parsed] : []
  })
}

export async function getFusionRunForUser(input: {
  id: string
  userId: string
  workspaceId: string
}): Promise<FusionRunRecord | null> {
  if (!validId(input.id) || !validScope(input.userId, input.workspaceId)) return null
  const [row] = await db.select().from(fusionRun).where(and(
    eq(fusionRun.id, input.id),
    eq(fusionRun.userId, input.userId),
    eq(fusionRun.workspaceId, input.workspaceId),
  )).limit(1)
  return row ? parseStoredRow(row) : null
}

export async function deleteFusionRunForUser(input: {
  id: string
  userId: string
  workspaceId: string
}): Promise<boolean> {
  if (!validId(input.id) || !validScope(input.userId, input.workspaceId)) return false
  const [deleted] = await db.delete(fusionRun).where(and(
    eq(fusionRun.id, input.id),
    eq(fusionRun.userId, input.userId),
    eq(fusionRun.workspaceId, input.workspaceId),
  )).returning({ id: fusionRun.id })
  return Boolean(deleted)
}

function normalizeCreateInput(input: FusionRunCreateInput):
  | { error: FusionRunValidationError }
  | { value: Omit<FusionRunRecord, 'createdAt' | 'id' | 'updatedAt'> } {
  if (!validScope(input.userId, input.workspaceId)) return { error: 'invalid_scope' }
  if (typeof input.prompt !== 'string' || input.prompt.trim().length < 1 || input.prompt.length > 20_000) {
    return { error: 'invalid_prompt' }
  }
  const selectedModels = readModelList(input.selectedModels)
  if (!selectedModels) return { error: 'invalid_selected_models' }
  if (!validModelId(input.fuserModel)) return { error: 'invalid_fuser_model' }
  if (typeof input.preset !== 'string' || !presets.has(input.preset)) return { error: 'invalid_preset' }
  if (typeof input.status !== 'string' || !statuses.has(input.status)) return { error: 'invalid_status' }
  if (input.degradationReason !== null && input.degradationReason !== 'judge_failed') {
    return { error: 'invalid_degradation_reason' }
  }
  if (input.status === 'completed' && input.degradationReason !== null) {
    return { error: 'invalid_degradation_reason' }
  }
  const candidates = readCandidates(input.candidates, selectedModels)
  if (!candidates) return { error: 'invalid_candidates' }
  const fused = readResult(input.fused)
  if (!fused || fused.model !== input.fuserModel) return { error: 'invalid_fused_result' }
  const candidatesJson = JSON.stringify(candidates)
  const fusedJson = JSON.stringify(fused)
  if (new TextEncoder().encode(candidatesJson).length + new TextEncoder().encode(fusedJson).length > FUSION_RUN_JSON_BYTES_MAX) {
    return { error: 'invalid_json_size' }
  }
  return {
    value: {
      candidates,
      degradationReason: input.degradationReason,
      fused,
      fuserModel: input.fuserModel,
      preset: input.preset as FusionRunPreset,
      prompt: input.prompt,
      selectedModels,
      status: input.status as FusionRunStatus,
      userId: input.userId as string,
      workspaceId: input.workspaceId as string,
    },
  }
}

function parseStoredRow(row: typeof fusionRun.$inferSelect): FusionRunRecord | null {
  try {
    const selectedModels: unknown = JSON.parse(row.selectedModels)
    const candidates: unknown = JSON.parse(row.candidatesJson)
    const fused: unknown = JSON.parse(row.fusedJson)
    const normalized = normalizeCreateInput({
      candidates,
      degradationReason: row.degradationReason,
      fused,
      fuserModel: row.fuserModel,
      preset: row.preset,
      prompt: row.prompt,
      selectedModels,
      status: row.status,
      userId: row.userId,
      workspaceId: row.workspaceId,
    })
    if ('error' in normalized || !(row.createdAt instanceof Date) || !(row.updatedAt instanceof Date) || !validId(row.id)) return null
    return { ...normalized.value, createdAt: row.createdAt, id: row.id, updatedAt: row.updatedAt }
  } catch {
    return null
  }
}

function readCandidates(input: unknown, selectedModels: string[]): FusionPersistedResult[] | null {
  if (!Array.isArray(input) || input.length !== selectedModels.length) return null
  const candidates = input.map(readResult)
  if (candidates.some((candidate) => candidate === null)) return null
  const results = candidates as FusionPersistedResult[]
  const candidateModels = new Set(results.map(({ model }) => model))
  return candidateModels.size === selectedModels.length && selectedModels.every((model) => candidateModels.has(model))
    ? results
    : null
}

function readResult(input: unknown): FusionPersistedResult | null {
  if (!isRecord(input) || !hasOnlyKeys(input, ['content', 'error', 'evidence', 'model', 'pending', 'recovery'])) return null
  if (!validModelId(input.model)) return null
  if (typeof input.content !== 'string' || input.content.length > 200_000) return null
  if (input.error !== null && (typeof input.error !== 'string' || input.error.length < 1 || input.error.length > 2_000)) return null
  if (input.pending !== false) return null
  const evidence = input.evidence === null ? null : readEvidence(input.evidence)
  if (input.evidence !== null && !evidence) return null
  const recovery = input.recovery === null ? null : readRecovery(input.recovery)
  if (input.recovery !== null && !recovery) return null
  return {
    content: input.content,
    evidence,
    error: input.error,
    model: input.model,
    pending: false,
    recovery,
  }
}

const evidenceKeys = [
  'cacheSourceId',
  'generationId',
  'model',
  'provider',
  'providerRequestId',
  'providerResponseId',
  'statusCode',
  'upstreamModel',
  'usage',
]

function readEvidence(input: unknown): FusionPersistedEvidence | null {
  if (!isRecord(input) || !hasOnlyKeys(input, evidenceKeys)) return null
  const cacheSourceId = nullableBoundedString(input.cacheSourceId, 256)
  const generationId = nullableBoundedString(input.generationId, 256)
  const model = nullableModelId(input.model)
  const provider = nullableBoundedToken(input.provider, 80)
  const providerRequestId = nullableBoundedString(input.providerRequestId, 256)
  const providerResponseId = nullableBoundedString(input.providerResponseId, 256)
  const upstreamModel = nullableModelId(input.upstreamModel)
  if ([cacheSourceId, generationId, model, provider, providerRequestId, providerResponseId, upstreamModel].includes(undefined)) return null
  if (input.statusCode !== null && (!Number.isSafeInteger(input.statusCode) || (input.statusCode as number) < 100 || (input.statusCode as number) > 599)) return null
  const usage = input.usage === null ? null : readUsage(input.usage)
  if (input.usage !== null && !usage) return null
  return {
    cacheSourceId: cacheSourceId!,
    generationId: generationId!,
    model: model!,
    provider: provider!,
    providerRequestId: providerRequestId!,
    providerResponseId: providerResponseId!,
    statusCode: input.statusCode as number | null,
    upstreamModel: upstreamModel!,
    usage,
  }
}

function readUsage(input: unknown): FusionPersistedEvidence['usage'] {
  if (!isRecord(input) || !hasOnlyKeys(input, ['completionTokens', 'costMicroUsd', 'isByok', 'promptTokens', 'totalTokens'])) return null
  if (typeof input.isByok !== 'boolean') return null
  for (const key of ['completionTokens', 'costMicroUsd', 'promptTokens', 'totalTokens'] as const) {
    const value = input[key]
    if (value !== null && (!Number.isSafeInteger(value) || (value as number) < 0)) return null
  }
  return {
    completionTokens: input.completionTokens as number | null,
    costMicroUsd: input.costMicroUsd as number | null,
    isByok: input.isByok,
    promptTokens: input.promptTokens as number | null,
    totalTokens: input.totalTokens as number | null,
  }
}

function readRecovery(input: unknown): FusionPersistedRecovery | null {
  if (!isRecord(input) || !hasOnlyKeys(input, ['body', 'kind'])) return null
  if (typeof input.body !== 'string' || input.body.length < 1 || input.body.length > 2_000) return null
  if (typeof input.kind !== 'string' || !['auth', 'credits', 'model', 'provider', 'rate_limit', 'unknown'].includes(input.kind)) return null
  return { body: input.body, kind: input.kind as FusionPersistedRecovery['kind'] }
}

function readModelList(input: unknown): string[] | null {
  if (!Array.isArray(input) || input.length < 2 || input.length > 8 || !input.every(validModelId)) return null
  return new Set(input).size === input.length ? [...input] : null
}

function validModelId(input: unknown): input is string {
  return typeof input === 'string' && /^[A-Za-z0-9][A-Za-z0-9._~:/-]{0,199}$/.test(input)
}

function nullableModelId(input: unknown): string | null | undefined {
  return input === null ? null : validModelId(input) ? input : undefined
}

function nullableBoundedString(input: unknown, max: number): string | null | undefined {
  return input === null
    ? null
    : typeof input === 'string' && input.length > 0 && input.length <= max
      ? input
      : undefined
}

function nullableBoundedToken(input: unknown, max: number): string | null | undefined {
  const value = nullableBoundedString(input, max)
  return value === null || (value !== undefined && /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(value))
    ? value
    : undefined
}

function validScope(userId: unknown, workspaceId: unknown): userId is string {
  return validId(userId) && validId(workspaceId)
}

function validId(input: unknown): input is string {
  return typeof input === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(input)
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}

function hasOnlyKeys(input: Record<string, unknown>, allowed: string[]) {
  return Object.keys(input).length === allowed.length && Object.keys(input).every((key) => allowed.includes(key))
}
