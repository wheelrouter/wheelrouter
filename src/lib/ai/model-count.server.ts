import { countOpenAICompatibleModels } from "#/lib/ai/models";
import { readModelCatalogFilter } from "#/lib/ai/model-catalog-query.server";
import { authenticateOptionalApiRequest } from "#/lib/openai-compatible";

export async function handleModelCountRequest(request: Request) {
  const authResult = await authenticateOptionalApiRequest(request);

  if (authResult instanceof Response) {
    return authResult;
  }

  const filter = readModelCatalogFilter(request);

  if (filter instanceof Response) {
    return filter;
  }

  // Keep count responses filtered by the key's allow-list. This mirrors the
  // model list contract and avoids leaking catalog availability to constrained
  // child keys used by embedded apps or reseller workflows.
  const { listCallableGatewayModels } =
    await import("#/lib/ai/runtime-model-catalog.server");
  const catalog = await listCallableGatewayModels(
    authResult
      ? {
          apiKeyId: authResult.apiKeyId,
          apiKeyHash: authResult.apiKeyHash,
          userId: authResult.userId,
          workspaceId: authResult.workspaceId,
        }
      : null,
  );
  const response = Response.json(
    countOpenAICompatibleModels(
      {
        allowedModels: authResult?.allowedModels,
        categories: filter.categories,
        inputModalities: filter.inputModalities,
        outputModalities: filter.outputModalities,
        providers: filter.providers,
        query: filter.query,
        supportedParameters: filter.supportedParameters,
      },
      catalog,
    ),
  );

  if (authResult) {
    const { applyLimitHeaders, getApiKeyRateLimit, getUsageQuotaForUser } =
      await import("#/lib/usage.server");
    const [quota, rateLimit] = await Promise.all([
      getUsageQuotaForUser(authResult.userId),
      getApiKeyRateLimit(authResult.apiKeyId, authResult.requestsPerMinute),
    ]);

    applyLimitHeaders(response, { quota, rateLimit });
  }

  return response;
}
