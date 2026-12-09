import { readJsonObjectBody } from '#/lib/http-json'
import { authenticateApiRequest, openAIError } from '#/lib/openai-compatible'
import type {
  ProviderIncidentInput,
  ProviderIncidentUpdateInput,
  ProviderIncidentValidationError,
} from '#/lib/provider-incidents.server'

export async function handleProviderIncidentsListRequest(request: Request) {
  const authResult = await requireIncidentManagementKey(request)
  if (authResult instanceof Response) return authResult

  const { listProviderIncidentsForOperator } = await import(
    '#/lib/provider-incidents.server'
  )
  const url = new URL(request.url)

  return Response.json(
    await listProviderIncidentsForOperator({
      limit: readOptionalInteger(url.searchParams.get('limit')),
      offset: readOptionalInteger(url.searchParams.get('offset')),
      provider: url.searchParams.get('provider') ?? undefined,
      severity: url.searchParams.get('severity') ?? undefined,
      status: url.searchParams.get('status') ?? undefined,
    }),
  )
}

export async function handleProviderIncidentCreateRequest(request: Request) {
  const authResult = await requireIncidentManagementKey(request)
  if (authResult instanceof Response) return authResult

  const parsed = await readJsonObjectBody<ProviderIncidentInput>(request)
  if (!parsed.ok) return parsed.response

  const { createProviderIncidentForOperator } = await import(
    '#/lib/provider-incidents.server'
  )
  const result = await createProviderIncidentForOperator(parsed.body)

  if ('error' in result && result.error) {
    return providerIncidentValidationError(result.error)
  }
  return Response.json(result, { status: 201 })
}

export async function handleProviderIncidentUpdateRequest(
  request: Request,
  id: string,
) {
  const authResult = await requireIncidentManagementKey(request)
  if (authResult instanceof Response) return authResult

  const parsed = await readJsonObjectBody<ProviderIncidentUpdateInput>(request)
  if (!parsed.ok) return parsed.response

  const { updateProviderIncidentForOperator } = await import(
    '#/lib/provider-incidents.server'
  )
  const result = await updateProviderIncidentForOperator(id, parsed.body)

  if (!result) return providerIncidentNotFound()
  if ('error' in result && result.error) {
    return providerIncidentValidationError(result.error)
  }
  return Response.json(result)
}

export async function handleProviderIncidentGetRequest(
  request: Request,
  id: string,
) {
  const authResult = await requireIncidentManagementKey(request)
  if (authResult instanceof Response) return authResult

  const { getProviderIncidentForOperator } = await import(
    '#/lib/provider-incidents.server'
  )
  const result = await getProviderIncidentForOperator(id)

  return result ? Response.json(result) : providerIncidentNotFound()
}

export async function handleProviderIncidentDeleteRequest(
  request: Request,
  id: string,
) {
  const authResult = await requireIncidentManagementKey(request)
  if (authResult instanceof Response) return authResult

  const { deleteProviderIncidentForOperator } = await import(
    '#/lib/provider-incidents.server'
  )
  const result = await deleteProviderIncidentForOperator(id)

  return result ? Response.json(result) : providerIncidentNotFound()
}

export async function handleProviderIncidentResolveRequest(
  request: Request,
  id: string,
) {
  const authResult = await requireIncidentManagementKey(request)
  if (authResult instanceof Response) return authResult

  const { resolveProviderIncidentForOperator } = await import(
    '#/lib/provider-incidents.server'
  )
  const result = await resolveProviderIncidentForOperator(id)

  return result ? Response.json(result) : providerIncidentNotFound()
}

async function requireIncidentManagementKey(request: Request) {
  const authResult = await authenticateApiRequest(request)
  if (authResult instanceof Response) return authResult

  if (!authResult.canManageKeys) {
    return openAIError(
      'Only management keys can manage provider incidents.',
      403,
      'management_permission_required',
      'permission_error',
    )
  }

  return authResult
}

function providerIncidentValidationError(error: ProviderIncidentValidationError) {
  return openAIError(
    `Provider incident is invalid: ${error}.`,
    400,
    error,
    'invalid_request_error',
  )
}

function providerIncidentNotFound() {
  return openAIError(
    'Provider incident not found.',
    404,
    'provider_incident_not_found',
    'invalid_request_error',
  )
}

function readOptionalInteger(value: string | null) {
  if (!value) return undefined
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}
