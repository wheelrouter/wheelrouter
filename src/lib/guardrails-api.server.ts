import { readJsonObjectBody } from '#/lib/http-json'
import { authenticateApiRequest, openAIError } from '#/lib/openai-compatible'
import type { GuardrailWriteInput } from '#/lib/guardrails.server'

type AssignmentBody<TKey extends string> = Record<TKey, Array<string>>

export async function handleOpenRouterGuardrailsListRequest(request: Request) {
  const authResult = await requireGuardrailManagementKey(request)
  if (authResult instanceof Response) return authResult

  const url = new URL(request.url)
  const { listOpenRouterGuardrailsForUser } = await import('#/lib/guardrails.server')

  return Response.json(
    await listOpenRouterGuardrailsForUser(authResult.userId, {
      limit: readOptionalInteger(url.searchParams.get('limit')),
      offset: readOptionalInteger(url.searchParams.get('offset')),
      workspaceId: url.searchParams.get('workspace_id'),
    }),
  )
}

export async function handleOpenRouterGuardrailCreateRequest(request: Request) {
  const authResult = await requireGuardrailManagementKey(request)
  if (authResult instanceof Response) return authResult

  const parsed = await readJsonObjectBody<GuardrailWriteInput>(request)
  if (!parsed.ok) return parsed.response

  const { createOpenRouterGuardrailForUser } = await import('#/lib/guardrails.server')
  const result = await createOpenRouterGuardrailForUser(authResult.userId, parsed.body)

  if ('error' in result) return guardrailValidationError(result.error)
  return Response.json(result, { status: 201 })
}

export async function handleOpenRouterGuardrailGetRequest(
  request: Request,
  id: string,
) {
  const authResult = await requireGuardrailManagementKey(request)
  if (authResult instanceof Response) return authResult

  const { getOpenRouterGuardrailForUser } = await import('#/lib/guardrails.server')
  const result = await getOpenRouterGuardrailForUser(authResult.userId, id)

  return result ? Response.json(result) : guardrailNotFound()
}

export async function handleOpenRouterGuardrailUpdateRequest(
  request: Request,
  id: string,
) {
  const authResult = await requireGuardrailManagementKey(request)
  if (authResult instanceof Response) return authResult

  const parsed = await readJsonObjectBody<GuardrailWriteInput>(request)
  if (!parsed.ok) return parsed.response

  const { updateOpenRouterGuardrailForUser } = await import('#/lib/guardrails.server')
  const result = await updateOpenRouterGuardrailForUser(
    authResult.userId,
    id,
    parsed.body,
  )

  if (!result) return guardrailNotFound()
  if ('error' in result) return guardrailValidationError(result.error)
  return Response.json(result)
}

export async function handleOpenRouterGuardrailDeleteRequest(
  request: Request,
  id: string,
) {
  const authResult = await requireGuardrailManagementKey(request)
  if (authResult instanceof Response) return authResult

  const { deleteOpenRouterGuardrailForUser } = await import('#/lib/guardrails.server')
  const result = await deleteOpenRouterGuardrailForUser(authResult.userId, id)

  return result ? Response.json(result) : guardrailNotFound()
}

export async function handleOpenRouterGuardrailKeyAssignmentsListRequest(
  request: Request,
  guardrailId?: string,
) {
  const authResult = await requireGuardrailManagementKey(request)
  if (authResult instanceof Response) return authResult

  const url = new URL(request.url)
  const { listOpenRouterGuardrailKeyAssignmentsForUser } = await import(
    '#/lib/guardrails.server'
  )
  const result = await listOpenRouterGuardrailKeyAssignmentsForUser(
    authResult.userId,
    {
      guardrailId,
      limit: readOptionalInteger(url.searchParams.get('limit')),
      offset: readOptionalInteger(url.searchParams.get('offset')),
    },
  )

  return result ? Response.json(result) : guardrailNotFound()
}

export async function handleOpenRouterGuardrailKeysAssignRequest(
  request: Request,
  guardrailId: string,
) {
  const authResult = await requireGuardrailManagementKey(request)
  if (authResult instanceof Response) return authResult

  const parsed = await readGuardrailAssignmentBody(request, 'key_hashes')
  if (parsed instanceof Response) return parsed

  const { assignOpenRouterGuardrailKeysForUser } = await import(
    '#/lib/guardrails.server'
  )
  const result = await assignOpenRouterGuardrailKeysForUser(
    authResult.userId,
    guardrailId,
    parsed.key_hashes,
  )

  if (!result) return guardrailNotFound()
  if ('error' in result) return guardrailValidationError(result.error)
  return Response.json(result)
}

export async function handleOpenRouterGuardrailKeysRemoveRequest(
  request: Request,
  guardrailId: string,
) {
  const authResult = await requireGuardrailManagementKey(request)
  if (authResult instanceof Response) return authResult

  const parsed = await readGuardrailAssignmentBody(request, 'key_hashes')
  if (parsed instanceof Response) return parsed

  const { removeOpenRouterGuardrailKeysForUser } = await import(
    '#/lib/guardrails.server'
  )
  const result = await removeOpenRouterGuardrailKeysForUser(
    authResult.userId,
    guardrailId,
    parsed.key_hashes,
  )

  if (!result) return guardrailNotFound()
  if ('error' in result) return guardrailValidationError(result.error)
  return Response.json(result)
}

export async function handleOpenRouterGuardrailMemberAssignmentsListRequest(
  request: Request,
  guardrailId?: string,
) {
  const authResult = await requireGuardrailManagementKey(request)
  if (authResult instanceof Response) return authResult

  const url = new URL(request.url)
  const { listOpenRouterGuardrailMemberAssignmentsForUser } = await import(
    '#/lib/guardrails.server'
  )
  const result = await listOpenRouterGuardrailMemberAssignmentsForUser(
    authResult.userId,
    {
      guardrailId,
      limit: readOptionalInteger(url.searchParams.get('limit')),
      offset: readOptionalInteger(url.searchParams.get('offset')),
    },
  )

  return result ? Response.json(result) : guardrailNotFound()
}

export async function handleOpenRouterGuardrailMembersAssignRequest(
  request: Request,
  guardrailId: string,
) {
  const authResult = await requireGuardrailManagementKey(request)
  if (authResult instanceof Response) return authResult

  const parsed = await readGuardrailAssignmentBody(request, 'member_user_ids')
  if (parsed instanceof Response) return parsed

  const { assignOpenRouterGuardrailMembersForUser } = await import(
    '#/lib/guardrails.server'
  )
  const result = await assignOpenRouterGuardrailMembersForUser(
    authResult.userId,
    guardrailId,
    parsed.member_user_ids,
  )

  if (!result) return guardrailNotFound()
  if ('error' in result) return guardrailValidationError(result.error)
  return Response.json(result)
}

export async function handleOpenRouterGuardrailMembersRemoveRequest(
  request: Request,
  guardrailId: string,
) {
  const authResult = await requireGuardrailManagementKey(request)
  if (authResult instanceof Response) return authResult

  const parsed = await readGuardrailAssignmentBody(request, 'member_user_ids')
  if (parsed instanceof Response) return parsed

  const { removeOpenRouterGuardrailMembersForUser } = await import(
    '#/lib/guardrails.server'
  )
  const result = await removeOpenRouterGuardrailMembersForUser(
    authResult.userId,
    guardrailId,
    parsed.member_user_ids,
  )

  if (!result) return guardrailNotFound()
  if ('error' in result) return guardrailValidationError(result.error)
  return Response.json(result)
}

async function requireGuardrailManagementKey(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  if (!authResult.canManageKeys) {
    return openAIError(
      'Only management keys can manage guardrails.',
      403,
      'management_permission_required',
      'permission_error',
    )
  }

  return authResult
}

export async function readGuardrailAssignmentBody<TKey extends string>(
  request: Request,
  key: TKey,
): Promise<Response | AssignmentBody<TKey>> {
  const parsed = await readJsonObjectBody<Record<string, unknown>>(request)

  if (!parsed.ok) {
    return parsed.response
  }

  const bodyKeys = Object.keys(parsed.body)
  const value = parsed.body[key]
  if (
    bodyKeys.length !== 1 ||
    bodyKeys[0] !== key ||
    !Array.isArray(value) ||
    !value.every((item): item is string => typeof item === 'string')
  ) {
    return guardrailValidationError(`${key} must be an array of strings.`)
  }

  if (value.length < 1 || value.length > 100) {
    return guardrailValidationError(
      `${key} must contain between 1 and 100 strings.`,
    )
  }

  const normalized = [...new Set(value.map((item) => item.trim()))]
  if (normalized.some((item) => item.length < 1 || item.length > 160)) {
    return guardrailValidationError(
      `${key} entries must be non-empty strings up to 160 characters.`,
    )
  }

  return { [key]: normalized } as AssignmentBody<TKey>
}

function readOptionalInteger(value: string | null) {
  if (!value) return undefined
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

function guardrailValidationError(error: string) {
  return openAIError(error, 400, 'guardrail_invalid', 'invalid_request_error')
}

function guardrailNotFound() {
  return openAIError(
    'Guardrail not found.',
    404,
    'guardrail_not_found',
    'invalid_request_error',
  )
}
