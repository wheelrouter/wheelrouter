import { listOpenRouterProviders } from '#/lib/ai/providers'
import { authenticateOptionalApiRequest } from '#/lib/openai-compatible'

export async function handleProviderListRequest(request: Request) {
  const authResult = await authenticateOptionalApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const response = Response.json(listOpenRouterProviders())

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
