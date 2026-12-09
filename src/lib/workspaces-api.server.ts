import { readJsonObjectBody } from '#/lib/http-json'
import { authenticateApiRequest, openAIError } from '#/lib/openai-compatible'
import type { WorkspaceWriteInput } from '#/lib/workspaces.server'

type WorkspaceMembersBody = {
  user_ids?: unknown
}

type WorkspaceBudgetBody = {
  limit_usd?: unknown
}

export async function handleOpenRouterWorkspacesListRequest(request: Request) {
  const authResult = await requireWorkspaceManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const url = new URL(request.url)
  const { listOpenRouterWorkspacesForUser } = await import('#/lib/workspaces.server')

  return Response.json(
    await listOpenRouterWorkspacesForUser(authResult.userId, {
      limit: readOptionalInteger(url.searchParams.get('limit')),
      offset: readOptionalInteger(url.searchParams.get('offset')),
    }),
  )
}

export async function handleOpenRouterWorkspaceCreateRequest(request: Request) {
  const authResult = await requireWorkspaceManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const parsed = await readJsonObjectBody<WorkspaceWriteInput>(request)

  if (!parsed.ok) {
    return parsed.response
  }

  const { createOpenRouterWorkspaceForUser } = await import(
    '#/lib/workspaces.server'
  )
  const result = await createOpenRouterWorkspaceForUser(authResult.userId, parsed.body)

  if ('error' in result) {
    return workspaceValidationError(result.error)
  }

  return Response.json(result, { status: 201 })
}

export async function handleOpenRouterWorkspaceGetRequest(
  request: Request,
  idOrSlug: string,
) {
  const authResult = await requireWorkspaceManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const { getOpenRouterWorkspaceForUser } = await import('#/lib/workspaces.server')
  const result = await getOpenRouterWorkspaceForUser(authResult.userId, idOrSlug)

  return result ? Response.json(result) : workspaceNotFound()
}

export async function handleOpenRouterWorkspaceUpdateRequest(
  request: Request,
  idOrSlug: string,
) {
  const authResult = await requireWorkspaceManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const parsed = await readJsonObjectBody<WorkspaceWriteInput>(request)

  if (!parsed.ok) {
    return parsed.response
  }

  const { updateOpenRouterWorkspaceForUser } = await import(
    '#/lib/workspaces.server'
  )
  const result = await updateOpenRouterWorkspaceForUser(
    authResult.userId,
    idOrSlug,
    parsed.body,
  )

  if (!result) {
    return workspaceNotFound()
  }

  if ('error' in result) {
    return workspaceValidationError(result.error, result.status)
  }

  return Response.json(result)
}

export async function handleOpenRouterWorkspaceDeleteRequest(
  request: Request,
  idOrSlug: string,
) {
  const authResult = await requireWorkspaceManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const { deleteOpenRouterWorkspaceForUser } = await import(
    '#/lib/workspaces.server'
  )
  const result = await deleteOpenRouterWorkspaceForUser(authResult.userId, idOrSlug)

  if (!result) {
    return workspaceNotFound()
  }

  if ('error' in result) {
    return workspaceValidationError(result.error ?? 'Workspace cannot be deleted.', result.status ?? 400)
  }

  return Response.json(result)
}

export async function handleOpenRouterWorkspaceBudgetsListRequest(
  request: Request,
  idOrSlug: string,
) {
  const authResult = await requireWorkspaceManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const { listOpenRouterWorkspaceBudgetsForUser } = await import(
    '#/lib/workspaces.server'
  )
  const result = await listOpenRouterWorkspaceBudgetsForUser(
    authResult.userId,
    idOrSlug,
  )

  return result ? Response.json(result) : workspaceNotFound()
}

export async function handleOpenRouterWorkspaceBudgetUpsertRequest(
  request: Request,
  idOrSlug: string,
  interval: string,
) {
  const authResult = await requireWorkspaceManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const parsed = await readJsonObjectBody<WorkspaceBudgetBody>(request)

  if (!parsed.ok) {
    return parsed.response
  }

  const { upsertOpenRouterWorkspaceBudgetForUser } = await import(
    '#/lib/workspaces.server'
  )
  const result = await upsertOpenRouterWorkspaceBudgetForUser(
    authResult.userId,
    idOrSlug,
    interval,
    parsed.body,
  )

  if (!result) {
    return workspaceNotFound()
  }

  if ('error' in result) {
    return workspaceValidationError(result.error, result.status)
  }

  return Response.json(result)
}

export async function handleOpenRouterWorkspaceBudgetDeleteRequest(
  request: Request,
  idOrSlug: string,
  interval: string,
) {
  const authResult = await requireWorkspaceManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const { deleteOpenRouterWorkspaceBudgetForUser } = await import(
    '#/lib/workspaces.server'
  )
  const result = await deleteOpenRouterWorkspaceBudgetForUser(
    authResult.userId,
    idOrSlug,
    interval,
  )

  if (!result) {
    return workspaceNotFound()
  }

  if ('error' in result) {
    return workspaceValidationError(result.error, result.status)
  }

  return Response.json(result)
}

export async function handleOpenRouterWorkspaceMembersListRequest(
  request: Request,
  idOrSlug: string,
) {
  const authResult = await requireWorkspaceManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const { listOpenRouterWorkspaceMembersForUser } = await import(
    '#/lib/workspaces.server'
  )
  const result = await listOpenRouterWorkspaceMembersForUser(
    authResult.userId,
    idOrSlug,
  )

  if (!result) {
    return workspaceNotFound()
  }

  return Response.json(result)
}

export async function handleOpenRouterWorkspaceMembersAddRequest(
  request: Request,
  idOrSlug: string,
) {
  const authResult = await requireWorkspaceManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const parsed = await readWorkspaceMembersBody(request)

  if (parsed instanceof Response) {
    return parsed
  }

  const { addOpenRouterWorkspaceMembersForUser } = await import(
    '#/lib/workspaces.server'
  )
  const result = await addOpenRouterWorkspaceMembersForUser(
    authResult.userId,
    idOrSlug,
    parsed.user_ids,
  )

  if (!result) {
    return workspaceNotFound()
  }

  if ('error' in result) {
    return workspaceValidationError(result.error, result.status)
  }

  return Response.json(result)
}

export async function handleOpenRouterWorkspaceMembersRemoveRequest(
  request: Request,
  idOrSlug: string,
) {
  const authResult = await requireWorkspaceManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const parsed = await readWorkspaceMembersBody(request)

  if (parsed instanceof Response) {
    return parsed
  }

  const { removeOpenRouterWorkspaceMembersForUser } = await import(
    '#/lib/workspaces.server'
  )
  const result = await removeOpenRouterWorkspaceMembersForUser(
    authResult.userId,
    idOrSlug,
    parsed.user_ids,
    { actorApiKeyId: authResult.apiKeyId },
  )

  if (!result) {
    return workspaceNotFound()
  }

  if ('error' in result) {
    return workspaceValidationError(result.error, result.status)
  }

  return Response.json(result)
}

async function requireWorkspaceManagementKey(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  if (!authResult.canManageKeys) {
    return openAIError(
      'Only management keys can manage workspaces.',
      403,
      'management_permission_required',
      'permission_error',
    )
  }

  return authResult
}

async function readWorkspaceMembersBody(request: Request) {
  const parsed = await readJsonObjectBody<WorkspaceMembersBody>(request)

  if (!parsed.ok) {
    return parsed.response
  }

  if (
    !Array.isArray(parsed.body.user_ids) ||
    !parsed.body.user_ids.every((item) => typeof item === 'string')
  ) {
    return workspaceValidationError('user_ids must be an array of strings.')
  }

  return { user_ids: parsed.body.user_ids }
}

function readOptionalInteger(value: string | null) {
  if (!value) {
    return undefined
  }

  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

function workspaceValidationError(error: string, status = 400) {
  return openAIError(error, status, 'workspace_invalid', 'invalid_request_error')
}

function workspaceNotFound() {
  return openAIError(
    'Workspace not found.',
    404,
    'workspace_not_found',
    'invalid_request_error',
  )
}
