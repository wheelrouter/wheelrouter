import {
  findGatewayModelByPath,
  listGatewayModelEndpoints,
  type GatewayModelEndpointFilter,
} from '#/lib/ai/model-endpoints'
import { gatewayProviders } from '#/lib/ai/providers'
import {
  authenticateOptionalApiRequest,
  createOpenAIErrorBody,
  openAIError,
} from '#/lib/openai-compatible'

export async function handleModelEndpointsRequest({
  author,
  modelSlug,
  request,
}: {
  author: string
  modelSlug: string
  request: Request
}) {
  const authResult = await authenticateOptionalApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const model = findGatewayModelByPath(author, modelSlug)

  if (!model) {
    return Response.json(
      createOpenAIErrorBody({
        code: 'model_not_found',
        message: `Model ${author}/${modelSlug} was not found.`,
      }),
      { status: 404 },
    )
  }

  const filter = readModelEndpointFilter(request)

  if (filter instanceof Response) {
    return filter
  }

  const { getModelProviderOperationalSignals } = await import('#/lib/usage.server')
  const operationalSignals = await getModelProviderOperationalSignals(model.id)
  const response = Response.json(
    listGatewayModelEndpoints(model, filter, operationalSignals),
  )

  if (authResult) {
    const { applyLimitHeaders, getApiKeyRateLimit, getUsageQuotaForUser } =
      await import('#/lib/usage.server')
    const [quota, rateLimit] = await Promise.all([
      getUsageQuotaForUser(authResult.userId),
      getApiKeyRateLimit(authResult.apiKeyId, authResult.requestsPerMinute),
    ])

    applyLimitHeaders(response, { quota, rateLimit })
  }

  return response
}

function readModelEndpointFilter(request: Request): GatewayModelEndpointFilter | Response {
  const url = new URL(request.url)
  const provider = url.searchParams.get('provider')?.trim().toLowerCase()
  const status = url.searchParams.get('status')?.trim().toLowerCase()
  const dataPolicy = url.searchParams.get('data_policy')?.trim().toLowerCase()
  const zeroDataRetention = readBooleanParam(url.searchParams.get('zdr'))
  const byok = readBooleanParam(url.searchParams.get('byok'))
  const sharedCredits = readBooleanParam(url.searchParams.get('shared_credits'))

  const filter: GatewayModelEndpointFilter = {}

  if (status) {
    if (
      status !== 'available' &&
      status !== 'unavailable' &&
      status !== '0' &&
      status !== '-1'
    ) {
      return openAIError(
        `Unsupported status value: ${status}.`,
        400,
        'invalid_status',
        'invalid_request_error',
        'status',
      )
    }

    filter.status = status === 'available' || status === '0' ? 0 : -1
  }

  if (dataPolicy) {
    if (
      dataPolicy !== 'standard' &&
      dataPolicy !== 'configurable' &&
      dataPolicy !== 'zero-data-retention'
    ) {
      return openAIError(
        `Unsupported data_policy value: ${dataPolicy}.`,
        400,
        'invalid_data_policy',
        'invalid_request_error',
        'data_policy',
      )
    }

    filter.dataPolicy = dataPolicy
  }

  if (zeroDataRetention !== undefined) {
    filter.zeroDataRetention = zeroDataRetention
  }

  if (byok !== undefined) {
    filter.byok = byok
  }

  if (sharedCredits !== undefined) {
    filter.sharedCredits = sharedCredits
  }

  if (!provider) {
    return filter
  }

  // Provider filtering is intentionally exact. Loose matching here would make
  // downstream SDK retries hard to reason about, especially once multiple
  // endpoints exist for the same model family.
  const knownProvider = gatewayProviders.find((item) => item.id === provider)

  if (!knownProvider) {
    return openAIError(
      `Unsupported provider value: ${provider}.`,
      400,
      'invalid_provider',
      'invalid_request_error',
      'provider',
    )
  }

  filter.provider = knownProvider.id

  return filter
}

function readBooleanParam(input: string | null) {
  if (!input) {
    return undefined
  }

  const value = input.trim().toLowerCase()

  if (value === 'true' || value === '1') {
    return true
  }

  if (value === 'false' || value === '0') {
    return false
  }

  return undefined
}
