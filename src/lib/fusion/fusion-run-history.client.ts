export type FusionRunEvidence = {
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

export type FusionRunResult = {
  content: string
  evidence: FusionRunEvidence | null
  error: string | null
  model: string
  pending: false
  recovery: {
    body: string
    kind: 'auth' | 'credits' | 'model' | 'provider' | 'rate_limit' | 'unknown'
  } | null
}

export type FusionRunHistoryRecord = {
  candidates: FusionRunResult[]
  createdAt: string
  degradationReason: 'judge_failed' | null
  fused: FusionRunResult
  fuser: string
  id: string
  preset: 'quality' | 'budget' | 'fast' | 'custom'
  prompt: string
  selected: string[]
  status: 'completed' | 'degraded'
  updatedAt: string
}

export type CreateFusionRunHistoryInput = Omit<
  FusionRunHistoryRecord,
  'createdAt' | 'id' | 'updatedAt'
> & { workspaceId?: string | null }

export class FusionRunHistoryClientError extends Error {
  readonly code: 'invalid_request' | 'malformed_response' | 'request_failed'
  readonly status: number | null

  constructor(
    code: FusionRunHistoryClientError['code'],
    status: number | null,
  ) {
    super(code === 'malformed_response'
      ? 'Fusion history returned an invalid response.'
      : code === 'invalid_request'
        ? 'Fusion history request is invalid.'
        : 'Fusion history request failed.')
    this.name = 'FusionRunHistoryClientError'
    this.code = code
    this.status = status
  }
}

type TransportOptions = {
  fetchImplementation?: typeof fetch
  signal?: AbortSignal
  workspaceId?: string | null
}

export async function listFusionRunHistory(
  options: TransportOptions = {},
): Promise<FusionRunHistoryRecord[]> {
  const response = await request(endpoint(undefined, options.workspaceId), {
    credentials: 'same-origin',
    method: 'GET',
    signal: options.signal,
  }, options.fetchImplementation)
  const payload = await readJson(response)
  if (!isRecord(payload) || !hasOnlyKeys(payload, ['data', 'object']) || payload.object !== 'fusion_run_list' || !Array.isArray(payload.data) || payload.data.length > 30) {
    throw malformed(response.status)
  }
  return payload.data.map((item) => parseRun(item, response.status))
}

export async function createFusionRunHistory(
  input: CreateFusionRunHistoryInput,
  options: Omit<TransportOptions, 'workspaceId'> = {},
): Promise<FusionRunHistoryRecord> {
  const body = serializeCreateInput(input)
  const response = await request(endpoint(undefined, input.workspaceId), {
    body: JSON.stringify(body),
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    method: 'POST',
    signal: options.signal,
  }, options.fetchImplementation)
  const payload = await readJson(response)
  if (!isRecord(payload) || !hasOnlyKeys(payload, ['data', 'object']) || payload.object !== 'fusion_run') {
    throw malformed(response.status)
  }
  return parseRun(payload.data, response.status)
}

export async function deleteFusionRunHistory(input: {
  fetchImplementation?: typeof fetch
  id: string
  signal?: AbortSignal
  workspaceId?: string | null
}): Promise<{ deleted: true; id: string }> {
  if (!validId(input.id)) throw new FusionRunHistoryClientError('invalid_request', null)
  const response = await request(endpoint(input.id, input.workspaceId), {
    credentials: 'same-origin',
    method: 'DELETE',
    signal: input.signal,
  }, input.fetchImplementation)
  const payload = await readJson(response)
  if (!isRecord(payload) || !hasOnlyKeys(payload, ['deleted', 'id', 'object']) || payload.deleted !== true || payload.id !== input.id || payload.object !== 'fusion_run_delete_receipt') {
    throw malformed(response.status)
  }
  return { deleted: true, id: input.id }
}

function endpoint(id?: string, workspaceId?: string | null) {
  if (workspaceId !== undefined && workspaceId !== null && !validId(workspaceId)) {
    throw new FusionRunHistoryClientError('invalid_request', null)
  }
  const path = id === undefined
    ? '/api/fusion/runs'
    : `/api/fusion/runs/${encodeURIComponent(id)}`
  return workspaceId ? `${path}?workspace_id=${encodeURIComponent(workspaceId)}` : path
}

async function request(url: string, init: RequestInit, implementation = fetch) {
  let response: Response
  try {
    response = await implementation(url, init)
  } catch (error) {
    if (isAbortError(error) || init.signal?.aborted) throw error
    throw new FusionRunHistoryClientError('request_failed', null)
  }
  if (!response.ok) {
    throw new FusionRunHistoryClientError('request_failed', response.status)
  }
  return response
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    throw malformed(response.status)
  }
}

function serializeCreateInput(input: CreateFusionRunHistoryInput) {
  const parsed = parseUiRun({
    ...input,
    createdAt: '2000-01-01T00:00:00.000Z',
    id: 'validation-only',
    updatedAt: '2000-01-01T00:00:00.000Z',
  })
  if (!parsed) throw new FusionRunHistoryClientError('invalid_request', null)
  return {
    candidates: parsed.candidates,
    degradationReason: parsed.degradationReason,
    fused: parsed.fused,
    fuserModel: parsed.fuser,
    preset: parsed.preset,
    prompt: parsed.prompt,
    selectedModels: parsed.selected,
    status: parsed.status,
  }
}

function parseRun(input: unknown, status: number): FusionRunHistoryRecord {
  if (!isRecord(input) || !hasOnlyKeys(input, [
    'candidates', 'createdAt', 'degradationReason', 'fused', 'fuserModel', 'id',
    'preset', 'prompt', 'selectedModels', 'status', 'updatedAt', 'userId', 'workspaceId',
  ])) throw malformed(status)
  const parsed = parseUiRun({
    candidates: input.candidates,
    createdAt: input.createdAt,
    degradationReason: input.degradationReason,
    fused: input.fused,
    fuser: input.fuserModel,
    id: input.id,
    preset: input.preset,
    prompt: input.prompt,
    selected: input.selectedModels,
    status: input.status,
    updatedAt: input.updatedAt,
  })
  if (!validId(input.userId) || !validId(input.workspaceId) || !parsed) throw malformed(status)
  return parsed
}

function parseUiRun(input: unknown): FusionRunHistoryRecord | null {
  if (!isRecord(input)) return null
  if (!validId(input.id) || !validIsoDate(input.createdAt) || !validIsoDate(input.updatedAt)) return null
  if (typeof input.prompt !== 'string' || input.prompt.trim().length < 1 || input.prompt.length > 20_000) return null
  const selected = readModels(input.selected)
  if (!selected || !validModel(input.fuser)) return null
  if (!['quality', 'budget', 'fast', 'custom'].includes(input.preset as string)) return null
  if (!['completed', 'degraded'].includes(input.status as string)) return null
  if (input.degradationReason !== null && input.degradationReason !== 'judge_failed') return null
  const candidates = Array.isArray(input.candidates) ? input.candidates.map(readResult) : []
  if (candidates.length !== selected.length || candidates.some((item) => item === null)) return null
  const fused = readResult(input.fused)
  if (!fused || fused.model !== input.fuser) return null
  return {
    candidates: candidates as FusionRunResult[],
    createdAt: input.createdAt,
    degradationReason: input.degradationReason,
    fused,
    fuser: input.fuser,
    id: input.id,
    preset: input.preset as FusionRunHistoryRecord['preset'],
    prompt: input.prompt,
    selected,
    status: input.status as FusionRunHistoryRecord['status'],
    updatedAt: input.updatedAt,
  }
}

function readResult(input: unknown): FusionRunResult | null {
  if (!isRecord(input) || !hasOnlyKeys(input, ['content', 'evidence', 'error', 'model', 'pending', 'recovery'])) return null
  if (!validModel(input.model) || typeof input.content !== 'string' || input.content.length > 200_000 || input.pending !== false) return null
  if (input.error !== null && (typeof input.error !== 'string' || input.error.length < 1 || input.error.length > 2_000)) return null
  const evidence = input.evidence === null ? null : readEvidence(input.evidence)
  const recovery = input.recovery === null ? null : readRecovery(input.recovery)
  if ((input.evidence !== null && !evidence) || (input.recovery !== null && !recovery)) return null
  return { content: input.content, evidence, error: input.error, model: input.model, pending: false, recovery }
}

function readEvidence(input: unknown): FusionRunEvidence | null {
  const keys = ['cacheSourceId', 'generationId', 'model', 'provider', 'providerRequestId', 'providerResponseId', 'statusCode', 'upstreamModel', 'usage']
  if (!isRecord(input) || !hasOnlyKeys(input, keys)) return null
  for (const key of ['cacheSourceId', 'generationId', 'providerRequestId', 'providerResponseId'] as const) {
    if (!nullableString(input[key], 256)) return null
  }
  if (!nullableModel(input.model) || !nullableModel(input.upstreamModel) || !nullableToken(input.provider, 80)) return null
  if (input.statusCode !== null && (!Number.isSafeInteger(input.statusCode) || (input.statusCode as number) < 100 || (input.statusCode as number) > 599)) return null
  const usage = input.usage === null ? null : readUsage(input.usage)
  if (input.usage !== null && !usage) return null
  return { ...input, usage } as FusionRunEvidence
}

function readUsage(input: unknown): FusionRunEvidence['usage'] {
  if (!isRecord(input) || !hasOnlyKeys(input, ['completionTokens', 'costMicroUsd', 'isByok', 'promptTokens', 'totalTokens']) || typeof input.isByok !== 'boolean') return null
  for (const key of ['completionTokens', 'costMicroUsd', 'promptTokens', 'totalTokens'] as const) {
    const value = input[key]
    if (value !== null && (!Number.isSafeInteger(value) || (value as number) < 0)) return null
  }
  return input as FusionRunEvidence['usage']
}

function readRecovery(input: unknown): FusionRunResult['recovery'] {
  if (!isRecord(input) || !hasOnlyKeys(input, ['body', 'kind'])) return null
  if (typeof input.body !== 'string' || input.body.length < 1 || input.body.length > 2_000) return null
  if (!['auth', 'credits', 'model', 'provider', 'rate_limit', 'unknown'].includes(input.kind as string)) return null
  return input as FusionRunResult['recovery']
}

function readModels(input: unknown): string[] | null {
  if (!Array.isArray(input) || input.length < 2 || input.length > 8 || !input.every(validModel)) return null
  return new Set(input).size === input.length ? [...input] : null
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}

function hasOnlyKeys(input: Record<string, unknown>, keys: string[]) {
  return Object.keys(input).length === keys.length && Object.keys(input).every((key) => keys.includes(key))
}

function validId(input: unknown): input is string {
  return typeof input === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(input)
}

function validModel(input: unknown): input is string {
  return typeof input === 'string' && /^[A-Za-z0-9][A-Za-z0-9._~:/-]{0,199}$/.test(input)
}

function validIsoDate(input: unknown): input is string {
  if (typeof input !== 'string') return false
  try { return new Date(input).toISOString() === input } catch { return false }
}

function nullableString(input: unknown, max: number) {
  return input === null || (typeof input === 'string' && input.length > 0 && input.length <= max)
}

function nullableModel(input: unknown) {
  return input === null || validModel(input)
}

function nullableToken(input: unknown, max: number) {
  return input === null || (typeof input === 'string' && input.length <= max && /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(input))
}

function malformed(status: number) {
  return new FusionRunHistoryClientError('malformed_response', status)
}

function isAbortError(error: unknown) {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
}
