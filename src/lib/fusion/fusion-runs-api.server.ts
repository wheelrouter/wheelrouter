import {
  API_ERROR_CODES,
  apiErrorResponse,
  readJsonObjectBody,
  requireSameOriginMutation,
} from '#/lib/http-json'

type FusionRunRequestBody = {
  candidates?: unknown
  degradationReason?: unknown
  fused?: unknown
  fuserModel?: unknown
  preset?: unknown
  prompt?: unknown
  selectedModels?: unknown
  status?: unknown
}

const privateResponseHeaders = {
  'cache-control': 'private, no-store',
  vary: 'Cookie',
}

export async function handleFusionRunListRequest(request: Request) {
  try {
    const scope = await resolveRequestScope(request)
    if (scope instanceof Response) return privateResponse(scope)
    const { listFusionRunsForUser } = await import('#/lib/fusion/fusion-runs.server')
    const runs = await listFusionRunsForUser(scope)
    return privateJson({ data: runs, object: 'fusion_run_list' })
  } catch {
    return unavailableResponse()
  }
}

export async function handleFusionRunCreateRequest(request: Request) {
  const originError = requireSameOriginMutation(request)
  if (originError) return privateResponse(originError)

  try {
    const scope = await resolveRequestScope(request)
    if (scope instanceof Response) return privateResponse(scope)
    const parsed = await readJsonObjectBody<FusionRunRequestBody>(request)
    if (!parsed.ok) return privateResponse(parsed.response)

    const { createFusionRunForUser } = await import('#/lib/fusion/fusion-runs.server')
    const result = await createFusionRunForUser({
      candidates: parsed.body.candidates,
      degradationReason: parsed.body.degradationReason,
      fused: parsed.body.fused,
      fuserModel: parsed.body.fuserModel,
      preset: parsed.body.preset,
      prompt: parsed.body.prompt,
      selectedModels: parsed.body.selectedModels,
      status: parsed.body.status,
      ...scope,
    })
    if (!result) return unavailableResponse()
    if ('error' in result) {
      return privateError(
        400,
        `Fusion run request is invalid: ${result.error}.`,
      )
    }
    return privateJson({ data: result, object: 'fusion_run' }, 201)
  } catch {
    return unavailableResponse()
  }
}

export async function handleFusionRunGetRequest(request: Request, id: string) {
  try {
    const scope = await resolveRequestScope(request)
    if (scope instanceof Response) return privateResponse(scope)
    if (!validId(id)) return privateError(400, 'A valid Fusion run id is required.')

    const { getFusionRunForUser } = await import('#/lib/fusion/fusion-runs.server')
    const run = await getFusionRunForUser({ id, ...scope })
    if (!run) return notFoundResponse()
    return privateJson({ data: run, object: 'fusion_run' })
  } catch {
    return unavailableResponse()
  }
}

export async function handleFusionRunDeleteRequest(request: Request, id: string) {
  const originError = requireSameOriginMutation(request)
  if (originError) return privateResponse(originError)

  try {
    const scope = await resolveRequestScope(request)
    if (scope instanceof Response) return privateResponse(scope)
    if (!validId(id)) return privateError(400, 'A valid Fusion run id is required.')

    const { deleteFusionRunForUser } = await import('#/lib/fusion/fusion-runs.server')
    const deleted = await deleteFusionRunForUser({ id, ...scope })
    if (!deleted) return notFoundResponse()
    return privateJson({ deleted: true, id, object: 'fusion_run_delete_receipt' })
  } catch {
    return unavailableResponse()
  }
}

async function resolveRequestScope(request: Request) {
  const [{ readCurrentSession }, workspaceModule] = await Promise.all([
    import('#/lib/session.server'),
    import('#/lib/workspaces.server'),
  ])
  const session = await readCurrentSession()
  if (!session) {
    return apiErrorResponse(API_ERROR_CODES.unauthorized, 'Unauthorized', 401)
  }

  const url = new URL(request.url)
  const rawWorkspaceId = url.searchParams.get('workspace_id')
  if (rawWorkspaceId === null) {
    const workspace = await workspaceModule.ensureDefaultWorkspaceForUser(
      session.user.id,
    )
    return { userId: session.user.id, workspaceId: workspace.id }
  }

  const workspaceId = rawWorkspaceId.trim()
  if (!validId(workspaceId)) {
    return apiErrorResponse(
      API_ERROR_CODES.invalidRequest,
      'A valid workspace_id is required.',
      400,
    )
  }
  const access = await workspaceModule.resolveWorkspaceRoleForUser(
    session.user.id,
    workspaceId,
  )
  if (!access) {
    return apiErrorResponse(
      API_ERROR_CODES.invalidRequest,
      'Workspace is unavailable.',
      404,
    )
  }
  return { userId: session.user.id, workspaceId: access.workspaceId }
}

function privateJson(body: unknown, status = 200) {
  return Response.json(body, { headers: privateResponseHeaders, status })
}

function privateError(status: number, message: string) {
  return privateResponse(
    apiErrorResponse(API_ERROR_CODES.invalidRequest, message, status),
  )
}

function notFoundResponse() {
  return privateError(404, 'Fusion run not found.')
}

function unavailableResponse() {
  return privateError(503, 'Fusion run storage is unavailable.')
}

function privateResponse(response: Response) {
  const headers = new Headers(response.headers)
  headers.set('cache-control', privateResponseHeaders['cache-control'])
  headers.set('vary', privateResponseHeaders.vary)
  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  })
}

function validId(input: unknown): input is string {
  return typeof input === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(input)
}
