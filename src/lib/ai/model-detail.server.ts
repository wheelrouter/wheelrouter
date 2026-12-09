import { findGatewayModel, toOpenRouterModel } from '#/lib/ai/models'
import {
  authenticateOptionalApiRequest,
  createOpenAIErrorBody,
} from '#/lib/openai-compatible'

export async function handleModelDetailRequest({
  author,
  slug,
  request,
}: {
  author: string
  slug: string
  request: Request
}) {
  const authResult = await authenticateOptionalApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const modelId = `${author}/${slug}`
  const model = findGatewayModel(modelId)

  if (!model || !isModelAllowed(model.id, authResult?.allowedModels)) {
    return Response.json(
      createOpenAIErrorBody({
        code: 'model_not_found',
        message: `Model ${modelId} was not found.`,
      }),
      { status: 404 },
    )
  }

  const response = Response.json({ data: toOpenRouterModel(model) })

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

function isModelAllowed(modelId: string, allowedModels: Array<string> | undefined) {
  return !allowedModels || allowedModels.length === 0 || allowedModels.includes(modelId)
}
