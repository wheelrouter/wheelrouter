import { readJsonObjectBody } from '#/lib/http-json'
import { authenticateApiRequest, openAIError } from '#/lib/openai-compatible'
import type {
  ObservabilityDestinationInput,
  ObservabilityDestinationUpdateInput,
} from '#/lib/observability-destinations.server'

export async function handleOpenRouterObservabilityDestinationsListRequest(
  request: Request,
) {
  const authResult = await requireObservabilityManagementKey(request)
  if (authResult instanceof Response) return authResult

  const url = new URL(request.url)
  const { listOpenRouterObservabilityDestinationsForUser } =
    await import('#/lib/observability-destinations.server')

  return Response.json(
    await listOpenRouterObservabilityDestinationsForUser(authResult.userId, {
      limit: readOptionalInteger(url.searchParams.get('limit')),
      offset: readOptionalInteger(url.searchParams.get('offset')),
      workspaceId: url.searchParams.get('workspace_id'),
    }),
  )
}

export async function handleOpenRouterObservabilityDestinationCreateRequest(
  request: Request,
) {
  const authResult = await requireObservabilityManagementKey(request)
  if (authResult instanceof Response) return authResult

  const parsed =
    await readJsonObjectBody<ObservabilityDestinationInput>(request)
  if (!parsed.ok) return parsed.response

  const { createOpenRouterObservabilityDestinationForUser } =
    await import('#/lib/observability-destinations.server')
  const result = await createOpenRouterObservabilityDestinationForUser(
    authResult.userId,
    parsed.body,
  )

  if ('error' in result) return observabilityValidationError(result.error)
  return Response.json(result, { status: 201 })
}

export async function handleOpenRouterObservabilityDestinationGetRequest(
  request: Request,
  id: string,
) {
  const authResult = await requireObservabilityManagementKey(request)
  if (authResult instanceof Response) return authResult

  const { getOpenRouterObservabilityDestinationForUser } =
    await import('#/lib/observability-destinations.server')
  const result = await getOpenRouterObservabilityDestinationForUser(
    authResult.userId,
    id,
  )
  return result ? Response.json(result) : observabilityNotFound()
}

export async function handleOpenRouterObservabilityDeliveryHistoryListRequest(
  request: Request,
  id: string,
) {
  const authResult = await requireObservabilityManagementKey(request)
  if (authResult instanceof Response) return authResult

  try {
    const url = new URL(request.url)
    const workspaceId = url.searchParams.get('workspace_id')
    const { getOpenRouterObservabilityDestinationForUser } =
      await import('#/lib/observability-destinations.server')
    const destination = await getOpenRouterObservabilityDestinationForUser(
      authResult.userId,
      id,
    )
    if (
      !destination ||
      (workspaceId !== null && destination.data.workspace_id !== workspaceId)
    ) {
      return observabilityNotFound()
    }

    const { listObservabilityDeliveryHistoryForUser } =
      await import('#/lib/observability-delivery-history.server')
    const result = await listObservabilityDeliveryHistoryForUser(
      authResult.userId,
      {
        destinationId: id,
        limit: readOptionalInteger(url.searchParams.get('limit')),
        offset: readOptionalInteger(url.searchParams.get('offset')),
        workspaceId: workspaceId ?? undefined,
      },
    )
    return result ? Response.json(result) : observabilityNotFound()
  } catch {
    console.warn('Observability delivery history lookup failed.')
    return openAIError(
      'Observability delivery history is temporarily unavailable.',
      500,
      'observability_delivery_history_unavailable',
      'api_error',
    )
  }
}

export async function handleOpenRouterObservabilityDestinationAuditEventsListRequest(
  request: Request,
) {
  const authResult = await requireObservabilityManagementKey(request)
  if (authResult instanceof Response) return authResult

  const url = new URL(request.url)
  const query = readObservabilityDestinationAuditQuery(url.searchParams)
  if (!query) return observabilityDestinationAuditValidationError()

  try {
    const { getOpenRouterWorkspaceForUser } =
      await import('#/lib/workspaces.server')
    const workspace = await getOpenRouterWorkspaceForUser(
      authResult.userId,
      query.workspaceId,
    )
    if (!workspace) return observabilityWorkspaceNotFound()

    const { listObservabilityDestinationAuditEvents } =
      await import('#/lib/observability-destination-audit.server')
    const result = await listObservabilityDestinationAuditEvents(query)

    return Response.json({
      data: result.data.map(
        ({ action, actor_user_id, destination_id, occurred_at }) => ({
          action,
          actor_user_id,
          destination_id,
          occurred_at,
        }),
      ),
      has_more: result.has_more,
      limit: result.limit,
      object: result.object,
      offset: result.offset,
      total_count: result.total_count,
    })
  } catch {
    console.warn('Observability destination audit lookup failed.')
    return openAIError(
      'Observability destination audit history is temporarily unavailable.',
      500,
      'observability_destination_audit_unavailable',
      'api_error',
    )
  }
}

export async function handleOpenRouterObservabilityDestinationUpdateRequest(
  request: Request,
  id: string,
) {
  const authResult = await requireObservabilityManagementKey(request)
  if (authResult instanceof Response) return authResult

  const parsed =
    await readJsonObjectBody<ObservabilityDestinationUpdateInput>(request)
  if (!parsed.ok) return parsed.response

  const { updateOpenRouterObservabilityDestinationForUser } =
    await import('#/lib/observability-destinations.server')
  const result = await updateOpenRouterObservabilityDestinationForUser(
    authResult.userId,
    id,
    parsed.body,
  )
  if (!result) return observabilityNotFound()
  if ('error' in result) return observabilityValidationError(result.error)
  return Response.json(result)
}

export async function handleOpenRouterObservabilityDestinationDeleteRequest(
  request: Request,
  id: string,
) {
  const authResult = await requireObservabilityManagementKey(request)
  if (authResult instanceof Response) return authResult

  const { deleteOpenRouterObservabilityDestinationForUser } =
    await import('#/lib/observability-destinations.server')
  const result = await deleteOpenRouterObservabilityDestinationForUser(
    authResult.userId,
    id,
  )
  return result ? Response.json(result) : observabilityNotFound()
}

async function requireObservabilityManagementKey(request: Request) {
  const authResult = await authenticateApiRequest(request)
  if (authResult instanceof Response) return authResult

  if (!authResult.canManageKeys) {
    return openAIError(
      'Only management keys can manage observability destinations.',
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

function readObservabilityDestinationAuditQuery(searchParams: URLSearchParams) {
  const allowedKeys = new Set([
    'workspace_id',
    'destination_id',
    'action',
    'limit',
    'offset',
  ])
  if (
    [...searchParams.keys()].some((key) => !allowedKeys.has(key)) ||
    searchParams.getAll('workspace_id').length !== 1 ||
    searchParams.getAll('destination_id').length > 1 ||
    searchParams.getAll('action').length > 1 ||
    searchParams.getAll('limit').length > 1 ||
    searchParams.getAll('offset').length > 1
  ) {
    return null
  }

  const workspaceId = searchParams.get('workspace_id')?.trim()
  const destinationId = searchParams.get('destination_id')?.trim()
  const action = readObservabilityDestinationAuditAction(
    searchParams.get('action'),
  )
  const limit = readStrictQueryInteger(searchParams.get('limit'), 1, 100)
  const offset = readStrictQueryInteger(
    searchParams.get('offset'),
    0,
    Number.MAX_SAFE_INTEGER,
  )
  if (
    !workspaceId ||
    destinationId === '' ||
    action === null ||
    limit === null ||
    offset === null
  ) {
    return null
  }

  return {
    ...(action === undefined ? {} : { action }),
    ...(destinationId === undefined ? {} : { destinationId }),
    ...(limit === undefined ? {} : { limit }),
    ...(offset === undefined ? {} : { offset }),
    workspaceId,
  }
}

function readObservabilityDestinationAuditAction(
  value: string | null,
): 'created' | 'enabled' | 'disabled' | 'deleted' | null | undefined {
  if (value === null) return undefined
  if (
    value === 'created' ||
    value === 'enabled' ||
    value === 'disabled' ||
    value === 'deleted'
  ) {
    return value
  }
  return null
}

function readStrictQueryInteger(
  value: string | null,
  minimum: number,
  maximum: number,
) {
  if (value === null) return undefined
  if (!/^(?:0|[1-9]\d*)$/.test(value)) return null

  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum
    ? parsed
    : null
}

function observabilityValidationError(error: string) {
  return openAIError(
    error,
    400,
    'observability_destination_invalid',
    'invalid_request_error',
  )
}

function observabilityNotFound() {
  return openAIError(
    'Observability destination not found.',
    404,
    'observability_destination_not_found',
    'invalid_request_error',
  )
}

function observabilityDestinationAuditValidationError() {
  return openAIError(
    'Valid filters require one non-empty workspace_id, optional non-empty destination_id, action created|enabled|disabled|deleted, and valid pagination.',
    400,
    'observability_destination_audit_invalid',
    'invalid_request_error',
  )
}

function observabilityWorkspaceNotFound() {
  return openAIError(
    'Workspace not found.',
    404,
    'workspace_not_found',
    'invalid_request_error',
  )
}
