import {
  gatewayModels,
  listOpenAICompatibleModels,
  type ModelOutputModality,
} from "#/lib/ai/models";
import { authenticateApiRequest } from "#/lib/openai-compatible";
import { openAIError } from "#/lib/gateway-core/openai-compatible";

export async function handleUnsupportedOpenRouterEndpointRequest(
  request: Request,
  options: { feature: string; param?: string | null },
) {
  const authResult = await authenticateApiRequest(request);

  if (authResult instanceof Response) {
    return authResult;
  }

  return openAIError(
    `${options.feature} is part of the OpenRouter-compatible API surface, but this gateway has not certified a production adapter for it yet.`,
    501,
    "unsupported_openrouter_endpoint",
    "invalid_request_error",
    options.param ?? null,
  );
}

export function handleEmbeddingModelsRequest(request: Request) {
  void request

  const response = listOpenAICompatibleModels({
    outputModalities: ["embeddings"] satisfies Array<ModelOutputModality>,
  });
  const hasEmbeddingModels = gatewayModels.some((model) =>
    (model.capabilities.output as ReadonlyArray<string>).includes("embeddings"),
  );

  if (hasEmbeddingModels) {
    return Response.json(response);
  }

  // Keep `/embeddings/models` truthfully available even before embedding
  // adapters are certified. Returning an empty OpenRouter-shaped model list is
  // clearer for SDK clients than a 404 and avoids inventing models that cannot
  // actually be billed/routed by this gateway.
  return Response.json({
    object: "list",
    data: [],
  });
}

export function handleEmptyOpenRouterListRequest() {
  // Several OpenRouter surfaces are platform registries rather than model
  // inference calls. Until the corresponding product module exists locally,
  // return an empty list with the standard envelope so clients can feature-detect
  // capability without mistaking the endpoint for a missing route.
  return Response.json({
    object: "list",
    data: [],
  });
}

export function handleEmptyOpenRouterDataListRequest() {
  // A few OpenRouter registry endpoints, including `/videos/models`, use a
  // plain `{ data }` envelope instead of the OpenAI-style `{ object, data }`
  // list shape. Keep this separate so route handlers document the contract they
  // are intentionally matching.
  return Response.json({
    data: [],
  });
}

export function handleDeprecatedCoinbaseCreditsRequest() {
  // OpenRouter removed Coinbase Commerce charge creation after the upstream
  // Coinbase APIs were deprecated. Keep the route unauthenticated and return a
  // permanent 410 so SDK clients do not retry or wait for a future adapter.
  return Response.json(
    {
      error: {
        code: 410,
        message:
          "The Coinbase APIs used by this endpoint have been deprecated, so the Coinbase Commerce credits API has been removed. Use the web credits purchase flow instead.",
      },
    },
    { status: 410 },
  );
}
