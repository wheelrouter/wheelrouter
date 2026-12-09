import { API_ERROR_CODES, apiErrorResponse } from '#/lib/http-json'
import type {
  PresetBulkArchiveResult,
  PresetDashboardRow,
  PresetStatusInput,
} from '#/lib/presets.server'

export type PresetPatchBody = {
  designatedVersionId?: unknown
  id?: unknown
  status?: unknown
}

export type PresetDeleteBody = {
  ids?: unknown
}

export type PresetPatchMutation =
  | { kind: 'status'; status: PresetStatusInput }
  | { kind: 'version'; versionId: string }

export type PresetListQuery = {
  limit?: number
  offset?: number
  q?: string
  status?: PresetStatusInput
}

export type PresetAuditQuery = {
  action?: string
  limit?: number
  offset?: number
  presetId?: string
}

export type ApplyPresetPatchMutationInput = {
  actorApiKeyId?: string | null
  mutation: PresetPatchMutation
  presetId: string
  userId: string
}

export type ArchivePresetIdsInput = {
  actorApiKeyId?: string | null
  ids: Array<string>
  requireAll?: boolean
  userId: string
}

export function parsePresetListQuery(searchParams: URLSearchParams): PresetListQuery | Response {
  const limit = parseBoundedInteger(searchParams, 'limit', 1, 100)
  if (limit instanceof Response) {
    return limit
  }

  const offset = parseBoundedInteger(searchParams, 'offset', 0, 100_000)
  if (offset instanceof Response) {
    return offset
  }

  const status = parsePresetListStatus(searchParams.get('status'))
  if (status instanceof Response) {
    return status
  }

  return {
    limit,
    offset,
    q: parsePresetSearchQuery(searchParams),
    status,
  }
}

export function parsePresetAuditQuery(searchParams: URLSearchParams): PresetAuditQuery | Response {
  const listQuery = parsePresetListQuery(searchParams)
  if (listQuery instanceof Response) {
    return listQuery
  }

  return {
    action: parseBoundedStringParam(searchParams, 'action', 80),
    limit: listQuery.limit,
    offset: listQuery.offset,
    presetId: parseBoundedStringParam(searchParams, 'id', 128),
  }
}

export function parsePresetListStatus(
  input: string | null,
): PresetStatusInput | undefined | Response {
  if (!input) {
    return undefined
  }

  const status = normalizePresetStatusInput(input)
  if (status) {
    return status
  }

  return apiErrorResponse(
    API_ERROR_CODES.invalidQuery,
    'status must be active, disabled, or archived.',
    400,
  )
}

export function parsePresetPatchMutation(
  body: PresetPatchBody,
): PresetPatchMutation | Response {
  const wantsStatusUpdate = body.status !== undefined
  const wantsVersionUpdate = body.designatedVersionId !== undefined

  if (wantsStatusUpdate === wantsVersionUpdate) {
    return apiErrorResponse(
      API_ERROR_CODES.presetInvalidPatch,
      'Set exactly one preset field: status or designatedVersionId.',
      400,
    )
  }

  if (wantsStatusUpdate) {
    const status = parsePresetStatus(body.status)
    return status instanceof Response ? status : { kind: 'status', status }
  }

  const versionId = parsePresetVersionId(body.designatedVersionId)
  return versionId instanceof Response ? versionId : { kind: 'version', versionId }
}

export function parseRequiredPresetId(input: unknown): string | Response {
  if (typeof input === 'string') {
    const id = input.trim()
    if (id.length > 0) {
      return id
    }
  }

  return apiErrorResponse(
    API_ERROR_CODES.missingPresetId,
    'Missing preset id',
    400,
  )
}

export function parsePresetDeleteIds(body: PresetDeleteBody): Array<string> | Response {
  const { ids } = body
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100) {
    return invalidPresetDeleteIdsResponse()
  }

  const normalizedIds: Array<string> = []
  for (const id of ids) {
    if (typeof id !== 'string') {
      return invalidPresetDeleteIdsResponse()
    }

    const value = id.trim()
    if (!value) {
      return invalidPresetDeleteIdsResponse()
    }

    normalizedIds.push(value)
  }

  return normalizedIds
}

export async function applyPresetPatchMutationForUser({
  actorApiKeyId,
  mutation,
  presetId,
  userId,
}: ApplyPresetPatchMutationInput): Promise<PresetDashboardRow | Response> {
  const { setDesignatedPresetVersionForUser, setPresetStatusForUser } = await import(
    '#/lib/presets.server'
  )
  // Keep both collection-style and resource-style PATCH endpoints on the same
  // mutation path. That way audit metadata, ownership checks, and 404 semantics
  // cannot drift as the OpenRouter-compatible control plane grows.
  const result =
    mutation.kind === 'status'
      ? await setPresetStatusForUser(userId, presetId, mutation.status, {
          actorApiKeyId,
        })
      : await setDesignatedPresetVersionForUser(
          userId,
          presetId,
          mutation.versionId,
          { actorApiKeyId },
        )

  if (!result || 'error' in result) {
    return apiErrorResponse(
      mutation.kind === 'status'
        ? API_ERROR_CODES.presetNotFound
        : API_ERROR_CODES.presetVersionNotFound,
      mutation.kind === 'status' ? 'Preset not found.' : 'Preset version not found.',
      404,
    )
  }

  return result
}

export async function archivePresetIdsForUser({
  actorApiKeyId,
  ids,
  requireAll = false,
  userId,
}: ArchivePresetIdsInput): Promise<PresetBulkArchiveResult | Response> {
  const { archivePresetsForUser } = await import('#/lib/presets.server')
  const result = await archivePresetsForUser(userId, ids, { actorApiKeyId })

  // Collection DELETE is intentionally tolerant so SDK callers can bulk archive
  // and receive `not_found_ids`. Resource DELETE is stricter and should behave
  // like an ordinary REST deletion when the one requested id is not owned/found.
  if (requireAll && result.not_found_ids.length > 0) {
    return apiErrorResponse(
      API_ERROR_CODES.presetNotFound,
      'Preset not found.',
      404,
    )
  }

  return result
}

function parsePresetStatus(input: unknown): PresetStatusInput | Response {
  if (typeof input === 'string') {
    const status = normalizePresetStatusInput(input)
    if (status) {
      return status
    }
  }

  return apiErrorResponse(
    API_ERROR_CODES.presetInvalidStatus,
    'Preset status must be active, disabled, or archived.',
    400,
  )
}

function invalidPresetDeleteIdsResponse() {
  return apiErrorResponse(
    API_ERROR_CODES.presetInvalidPatch,
    'ids must be a non-empty array of up to 100 preset ids.',
    400,
  )
}

function normalizePresetStatusInput(input: string): PresetStatusInput | null {
  const value = input.trim()

  if (value === 'inactive') {
    return 'disabled'
  }

  if (value === 'active' || value === 'disabled' || value === 'archived') {
    return value
  }

  return null
}

function parsePresetVersionId(input: unknown): string | Response {
  if (typeof input === 'string') {
    const versionId = input.trim()
    if (versionId.length > 0) {
      return versionId
    }
  }

  return apiErrorResponse(
    API_ERROR_CODES.missingPresetVersionId,
    'Missing preset version id',
    400,
  )
}

function parsePresetSearchQuery(searchParams: URLSearchParams) {
  // Keep search inputs bounded before they reach SQL LIKE matching. The value
  // is still escaped in the data layer, but truncating here keeps the public
  // control-plane contract cheap and predictable for SDK callers.
  return parseBoundedStringParam(searchParams, 'q', 100)
}

function parseBoundedStringParam(
  searchParams: URLSearchParams,
  name: 'action' | 'id' | 'q',
  maxLength: number,
) {
  const value = searchParams.get(name)?.trim()
  if (!value) {
    return undefined
  }

  return value.slice(0, maxLength)
}

function parseBoundedInteger(
  searchParams: URLSearchParams,
  name: 'limit' | 'offset',
  min: number,
  max: number,
) {
  const raw = searchParams.get(name)
  if (raw === null) {
    return undefined
  }

  const value = Number(raw)
  if (!Number.isInteger(value) || value < min || value > max || String(value) !== raw) {
    return apiErrorResponse(
      API_ERROR_CODES.invalidQuery,
      `${name} must be an integer between ${min} and ${max}.`,
      400,
    )
  }

  return value
}
