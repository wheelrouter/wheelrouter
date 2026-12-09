import { openAIError } from '#/lib/openai-compatible'
import { parsePresetListQuery } from '#/lib/preset-control-plane-api.server'
import {
  authenticatePresetManagementRequest,
  authenticatePresetReadRequest,
} from '#/lib/preset-management-auth.server'
import type { PresetDetail, PresetDetailVersion } from '#/lib/presets.server'

export async function handleOpenRouterPresetChatCompletionsCreateRequest(
  request: Request,
  slug: string,
) {
  return createPresetFromRequest(request, slug)
}

export async function handleOpenRouterPresetMessagesCreateRequest(
  request: Request,
  slug: string,
) {
  return createPresetFromRequest(request, slug)
}

export async function handleOpenRouterPresetResponsesCreateRequest(
  request: Request,
  slug: string,
) {
  return createPresetFromRequest(request, slug)
}

export async function handleListPresetsRequest(request: Request) {
  const authResult = await authenticatePresetReadRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const listQuery = parsePresetListQuery(new URL(request.url).searchParams)
  if (listQuery instanceof Response) {
    return listQuery
  }

  const { listPresetPageForUser } = await import('#/lib/presets.server')
  const page = await listPresetPageForUser(authResult.userId, listQuery)

  return Response.json({
    data: page.data.map((row) => ({
      created_at: row.createdAt,
      creator_user_id: authResult.userId,
      description: null,
      designated_version_id: null,
      id: row.id,
      name: row.name,
      slug: row.slug,
      status: row.status,
      status_updated_at: null,
      updated_at: row.updatedAt,
      workspace_id: row.workspaceId,
    })),
    total_count: page.total,
  })
}

export async function handleGetPresetRequest(
  request: Request,
  slug: string,
) {
  const detail = await readPresetDetailBySlug(request, slug)

  if (detail instanceof Response) {
    return detail
  }

  return Response.json({ data: toOpenRouterPreset(detail) })
}

export async function handleListPresetVersionsRequest(
  request: Request,
  slug: string,
) {
  const authResult = await authenticatePresetReadRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const url = new URL(request.url)
  const limit = readBoundedInteger(url.searchParams, 'limit', 50, 1, 100)
  if (limit instanceof Response) return limit
  const offset = readBoundedInteger(url.searchParams, 'offset', 0, 0, 100_000)
  if (offset instanceof Response) return offset

  const detail = await getPresetDetailBySlugForUser(authResult.userId, slug)
  if (!detail) {
    return openAIError('Preset not found.', 404, 'not_found', 'invalid_request_error')
  }

  const versions = [...detail.versions].sort((left, right) => left.version - right.version)

  return Response.json({
    data: versions
      .slice(offset, offset + limit)
      .map((version) => toOpenRouterPresetVersion(version, detail.id)),
    total_count: versions.length,
  })
}

export async function handleGetPresetVersionRequest(
  request: Request,
  slug: string,
  version: string,
) {
  const detail = await readPresetDetailBySlug(request, slug)

  if (detail instanceof Response) {
    return detail
  }

  const versionNumber = Number(version)
  if (!Number.isInteger(versionNumber) || versionNumber < 1 || String(versionNumber) !== version) {
    return openAIError(
      'version must be a positive integer.',
      400,
      'invalid_request_error',
      'invalid_request_error',
      'version',
    )
  }

  const row = detail.versions.find((candidate) => candidate.version === versionNumber)
  if (!row) {
    return openAIError('Preset version not found.', 404, 'not_found', 'invalid_request_error')
  }

  return Response.json({ data: toOpenRouterPresetVersion(row, detail.id) })
}

async function readPresetDetailBySlug(request: Request, slug: string) {
  const authResult = await authenticatePresetReadRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const detail = await getPresetDetailBySlugForUser(authResult.userId, slug)
  if (!detail) {
    return openAIError('Preset not found.', 404, 'not_found', 'invalid_request_error')
  }

  return detail
}

async function getPresetDetailBySlugForUser(userId: string, slug: string) {
  const { listPresetPageForUser, getPresetDetailForUser } = await import(
    '#/lib/presets.server'
  )
  const page = await listPresetPageForUser(userId, {
    limit: 1,
    offset: 0,
    q: slug,
  })
  const row = page.data.find((candidate) => candidate.slug === slug)

  return row ? getPresetDetailForUser(userId, row.id) : null
}

function toOpenRouterPreset(detail: PresetDetail) {
  const designatedVersion =
    detail.versions.find((version) => version.id === detail.designatedVersionId) ??
    null

  return {
    created_at: detail.createdAt,
    creator_user_id: null,
    description: detail.description,
    designated_version: designatedVersion
      ? toOpenRouterPresetVersion(designatedVersion, detail.id)
      : null,
    designated_version_id: detail.designatedVersionId,
    id: detail.id,
    name: detail.name,
    slug: detail.slug,
    status: detail.status,
    status_updated_at: null,
    updated_at: detail.updatedAt,
    workspace_id: detail.workspaceId,
  }
}

function toOpenRouterPresetVersion(version: PresetDetailVersion, presetId: string) {
  return {
    config: version.config,
    created_at: version.createdAt,
    creator_id: version.creatorId ?? '',
    id: version.id,
    preset_id: presetId,
    system_prompt: version.systemPrompt,
    updated_at: version.updatedAt,
    version: version.version,
  }
}

async function createPresetFromRequest(request: Request, slug: string) {
  const authResult = await authenticatePresetManagementRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const body = await readJsonObject(request)
  if (body instanceof Response) {
    return body
  }

  const { createOpenRouterPresetFromChatRequestForUser } = await import(
    '#/lib/presets.server'
  )
  const result = await createOpenRouterPresetFromChatRequestForUser(
    authResult.userId,
    slug,
    body,
    { actorApiKeyId: authResult.apiKeyId },
  )

  if ('error' in result) {
    return openAIError(
      result.error ?? 'Invalid preset request.',
      400,
      'invalid_request_error',
    )
  }

  return Response.json(result)
}

async function readJsonObject(request: Request) {
  let body: unknown

  try {
    body = await request.json()
  } catch {
    return openAIError('Request body must be valid JSON.', 400, 'invalid_request_error')
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return openAIError('Request body must be a JSON object.', 400, 'invalid_request_error')
  }

  return body as Record<string, unknown>
}

function readBoundedInteger(
  searchParams: URLSearchParams,
  name: string,
  defaultValue: number,
  min: number,
  max: number,
) {
  const input = searchParams.get(name)
  if (input === null) return defaultValue

  const value = Number(input)
  if (!Number.isInteger(value) || value < min || value > max || String(value) !== input) {
    return openAIError(
      `${name} must be an integer between ${min} and ${max}.`,
      400,
      'invalid_request_error',
      'invalid_request_error',
      name,
    )
  }

  return value
}
