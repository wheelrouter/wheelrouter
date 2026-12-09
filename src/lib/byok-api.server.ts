import {
  authenticateApiRequest,
  openAIError,
  readOpenAIJsonObjectBody,
} from '#/lib/openai-compatible'

type ByokRequestBody = {
  allowed_api_key_hashes?: unknown
  allowed_models?: unknown
  allowed_user_ids?: unknown
  disabled?: unknown
  is_fallback?: unknown
  key?: unknown
  name?: unknown
  provider?: unknown
  providerKey?: unknown
  workspace_id?: unknown
}

export async function handleOpenRouterByokListRequest(request: Request) {
  const authResult = await requireByokManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const { listOpenRouterByokCredentialsForUser } =
    await import('#/lib/byok.server')
  const searchParams = new URL(request.url).searchParams
  const provider = searchParams.get('provider')?.trim() || undefined
  const workspaceId =
    searchParams.get('workspace_id')?.trim() ||
    (await readDefaultWorkspaceId(authResult.userId))

  if (workspaceId) {
    const workspaceAccess = await requireByokWorkspaceAdmin(
      authResult.userId,
      workspaceId,
    )

    if (workspaceAccess) {
      return workspaceAccess
    }
  }

  return Response.json(
    await listOpenRouterByokCredentialsForUser(authResult.userId, {
      limit: readOptionalInteger(searchParams.get('limit')),
      offset: readOptionalInteger(searchParams.get('offset')),
      provider,
      workspaceId,
    }),
  )
}

export async function handleOpenRouterByokCreateRequest(request: Request) {
  const authResult = await requireByokManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const parsed = await readOpenAIJsonObjectBody<ByokRequestBody>(request)

  if (!parsed.ok) {
    return parsed.response
  }

  const { createOpenRouterByokCredentialForUser } =
    await import('#/lib/byok.server')
  const workspaceId =
    typeof parsed.body.workspace_id === 'string' &&
    parsed.body.workspace_id.trim()
      ? parsed.body.workspace_id.trim()
      : await readDefaultWorkspaceId(authResult.userId)
  const result = await createOpenRouterByokCredentialForUser(
    authResult.userId,
    { ...parsed.body, workspace_id: workspaceId },
  )

  if ('error' in result) {
    return byokValidationError(result.error ?? 'Invalid BYOK credential.')
  }

  return Response.json(result, { status: 201 })
}

export async function handleOpenRouterByokGetRequest(
  request: Request,
  id: string,
) {
  const authResult = await requireByokManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const { getOpenRouterByokCredentialForUser } =
    await import('#/lib/byok.server')
  const result = await getOpenRouterByokCredentialForUser(authResult.userId, id)

  return result ? Response.json(result) : byokNotFound()
}

export async function handleOpenRouterByokDeleteRequest(
  request: Request,
  id: string,
) {
  const authResult = await requireByokManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const { revokeProviderCredentialForUser } = await import('#/lib/byok.server')
  const result = await revokeProviderCredentialForUser(authResult.userId, id)

  return result ? Response.json(result) : byokNotFound()
}

export async function handleOpenRouterByokUpdateRequest(
  request: Request,
  id: string,
) {
  const authResult = await requireByokManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const parsed = await readOpenAIJsonObjectBody<ByokRequestBody>(request)

  if (!parsed.ok) {
    return parsed.response
  }

  const { updateOpenRouterByokCredentialForUser } =
    await import('#/lib/byok.server')
  const result = await updateOpenRouterByokCredentialForUser(
    authResult.userId,
    id,
    parsed.body,
  )

  if (!result) {
    return byokNotFound()
  }

  if ('error' in result) {
    return byokValidationError(result.error)
  }

  return Response.json(result)
}

async function requireByokManagementKey(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  if (!authResult.canManageKeys) {
    return openAIError(
      'Only management keys can manage BYOK provider credentials.',
      403,
      'management_permission_required',
      'permission_error',
    )
  }

  return authResult
}

function byokValidationError(error: string) {
  if (error === 'Workspace not found.') {
    return openAIError(
      error,
      404,
      'workspace_not_found',
      'invalid_request_error',
    )
  }

  if (error === 'Workspace admin access required.') {
    return openAIError(
      error,
      403,
      'workspace_admin_required',
      'permission_error',
    )
  }

  const code =
    error === 'Unsupported provider.'
      ? 'unsupported_provider'
      : 'provider_credential_invalid'

  return openAIError(error, 400, code, 'invalid_request_error')
}

async function requireByokWorkspaceAdmin(userId: string, workspaceId: string) {
  const { requireWorkspaceAdminForUser } = await import(
    '#/lib/workspaces.server'
  )
  const access = await requireWorkspaceAdminForUser(userId, workspaceId)

  if (!('error' in access)) {
    return null
  }

  return access.error === 'forbidden'
    ? openAIError(
        'Workspace admin access required.',
        403,
        'workspace_admin_required',
        'permission_error',
      )
    : openAIError(
        'Workspace not found.',
        404,
        'workspace_not_found',
        'invalid_request_error',
      )
}

async function readDefaultWorkspaceId(userId: string) {
  const { ensureDefaultWorkspaceForUser } = await import(
    '#/lib/workspaces.server'
  )
  return (await ensureDefaultWorkspaceForUser(userId)).id
}

function byokNotFound() {
  return openAIError(
    'BYOK provider credential not found.',
    404,
    'byok_credential_not_found',
    'invalid_request_error',
  )
}

function readOptionalInteger(value: string | null) {
  if (!value) {
    return undefined
  }

  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}
