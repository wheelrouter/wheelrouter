import { authenticateApiRequest, openAIError } from '#/lib/openai-compatible'

export async function handleOpenRouterOrganizationMembersListRequest(
  request: Request,
) {
  const authResult = await requireOrganizationManagementKey(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const url = new URL(request.url)
  const { listOpenRouterOrganizationMembersForUser } = await import(
    '#/lib/organization-members.server'
  )

  return Response.json(
    await listOpenRouterOrganizationMembersForUser(authResult.userId, {
      limit: readOptionalInteger(url.searchParams.get('limit')),
      offset: readOptionalInteger(url.searchParams.get('offset')),
    }),
  )
}

async function requireOrganizationManagementKey(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  if (!authResult.canManageKeys) {
    return openAIError(
      'Only management keys can list organization members.',
      403,
      'management_permission_required',
      'permission_error',
    )
  }

  return authResult
}

function readOptionalInteger(value: string | null) {
  if (!value) return undefined
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}
