import { listOpenAICompatibleModels } from "#/lib/ai/models";
import { readModelCatalogFilter } from "#/lib/ai/model-catalog-query.server";
import {
  authenticateApiRequest,
  authenticateOptionalApiRequest,
  openAIError,
} from "#/lib/openai-compatible";

export async function handleModelListRequest(request: Request) {
  return handleModelListRequestWithEnvelope(request, "openai");
}

export async function handleOpenRouterModelListRequest(request: Request) {
  return handleModelListRequestWithEnvelope(request, "openrouter");
}

async function handleModelListRequestWithEnvelope(
  request: Request,
  envelope: "openai" | "openrouter",
) {
  const authResult = await authenticateOptionalApiRequest(request);

  if (authResult instanceof Response) {
    return authResult;
  }

  const filter = readModelCatalogFilter(request);

  if (filter instanceof Response) {
    return filter;
  }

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
  ).catch(handleManagedCatalogFailure);
  if (catalog instanceof Response) return catalog;
  const modelList = listOpenAICompatibleModels(
    {
      // Anonymous catalog discovery mirrors OpenRouter's public model pages.
      // When a bearer key is present, keep respecting its allow-list so
      // embedded apps can expose a narrower model surface.
      allowedModels: authResult?.allowedModels,
      categories: filter.categories,
      inputModalities: filter.inputModalities,
      outputModalities: filter.outputModalities,
      providers: filter.providers,
      query: filter.query,
      supportedParameters: filter.supportedParameters,
    },
    catalog,
  );
  const responseBody =
    envelope === "openrouter"
      ? toOpenRouterModelListEnvelope(modelList)
      : modelList;
  const response = filter.useRss
    ? new Response(
        toModelCatalogRss(modelList, {
          baseUrl: new URL(request.url).origin,
          useChatLinks: filter.useRssChatLinks,
        }),
        {
          headers: {
            "content-type": "application/rss+xml; charset=utf-8",
          },
        },
      )
    : Response.json(responseBody);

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

export async function handleUserModelListRequest(request: Request) {
  const authResult = await authenticateApiRequest(request);

  if (authResult instanceof Response) {
    return authResult;
  }

  const filter = readModelCatalogFilter(request);

  if (filter instanceof Response) {
    return filter;
  }

  const { listCallableGatewayModels } =
    await import("#/lib/ai/runtime-model-catalog.server");
  const catalog = await listCallableGatewayModels({
    apiKeyId: authResult.apiKeyId,
    apiKeyHash: authResult.apiKeyHash,
    userId: authResult.userId,
    workspaceId: authResult.workspaceId,
  }).catch(handleManagedCatalogFailure);
  if (catalog instanceof Response) return catalog;
  const modelList = listOpenAICompatibleModels(
    {
      // OpenRouter filters this endpoint by user/provider/privacy policy. Until
      // workspace preferences and guardrails are stored locally, the API-key
      // allow-list is our concrete user-specific policy boundary.
      allowedModels: authResult.allowedModels,
      categories: filter.categories,
      inputModalities: filter.inputModalities,
      outputModalities: filter.outputModalities,
      providers: filter.providers,
      query: filter.query,
      supportedParameters: filter.supportedParameters,
    },
    catalog,
  );
  const response = Response.json(toOpenRouterModelListEnvelope(modelList));

  const { applyLimitHeaders, getApiKeyRateLimit, getUsageQuotaForUser } =
    await import("#/lib/usage.server");
  const [quota, rateLimit] = await Promise.all([
    getUsageQuotaForUser(authResult.userId),
    getApiKeyRateLimit(authResult.apiKeyId, authResult.requestsPerMinute),
  ]);

  applyLimitHeaders(response, { quota, rateLimit });

  return response;
}

function handleManagedCatalogFailure(error: unknown): Response {
  if (error instanceof Error && error.message === 'managed_core_insufficient_balance') {
    return openAIError('Insufficient credits.', 402, 'insufficient_credits');
  }
  throw error;
}

type OpenRouterModelList = ReturnType<typeof listOpenAICompatibleModels>;

function toOpenRouterModelListEnvelope(modelList: OpenRouterModelList) {
  // OpenRouter's public model catalog schema is a plain `{ data }` response,
  // while OpenAI-compatible `/v1/models` keeps `{ object: "list", data }`.
  // Keeping the conversion at the route boundary prevents SDK-specific
  // envelopes from leaking across compatibility surfaces.
  return {
    data: modelList.data,
  };
}

function toModelCatalogRss(
  modelList: OpenRouterModelList,
  options: { baseUrl: string; useChatLinks: boolean },
) {
  const items = modelList.data
    .map((model) => {
      const linkPath = options.useChatLinks
        ? `/chat?model=${encodeURIComponent(model.id)}`
        : model.links.details;
      const link = new URL(linkPath, options.baseUrl).toString();
      const description = [
        model.description,
        `Context: ${model.context_length}`,
        `Input: $${model.pricing.input_per_million_usd}/M tokens`,
        `Output: $${model.pricing.output_per_million_usd}/M tokens`,
        `Parameters: ${model.supported_parameters.join(", ")}`,
      ].join(" | ");

      return [
        "<item>",
        `  <guid isPermaLink="false">${escapeXml(model.id)}</guid>`,
        `  <title>${escapeXml(model.name)}</title>`,
        `  <link>${escapeXml(link)}</link>`,
        `  <description>${escapeXml(description)}</description>`,
        `  <category>${escapeXml(model.owned_by)}</category>`,
        "</item>",
      ].join("\n");
    })
    .join("\n");

  // OpenRouter exposes RSS as an alternate model-discovery representation. Keep
  // this view generated from the same typed catalog response as JSON so pricing,
  // filters, allow-lists, and model links cannot drift across formats.
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    "<channel>",
    "<title>WheelRouter Models</title>",
    "<link>" +
      escapeXml(new URL("/models", options.baseUrl).toString()) +
      "</link>",
    "<description>OpenRouter-compatible model catalog.</description>",
    items,
    "</channel>",
    "</rss>",
  ].join("\n");
}

function escapeXml(input: unknown) {
  return String(input)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
