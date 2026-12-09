import type { RoutingStrategy } from "#/lib/gateway-core/plugins";
import { openAIError } from "#/lib/gateway-core/openai-compatible";
import { validateChatCompletionRequest } from "#/lib/ai/chat-request-validation";
import {
  findGatewayModelInCatalog,
  supportsGatewayModelOutput,
  type GatewayModel,
} from "#/lib/ai/models";
import { readRequestedModelIds } from "#/lib/gateway-core/model-fallbacks";
import {
  applyModelRoutingShortcut,
  readModelRoutingShortcut,
  type ModelRoutingShortcut,
} from "#/lib/ai/model-routing-shortcuts";
import {
  createChatCompletionForModel,
  type ChatCompletionBeforeAttempt,
  type ChatCompletionBeforeManagedChannelFallback,
} from "#/lib/ai/providers/index.server";
import { resolveChatAutoRouter } from '#/lib/ai/auto-router-resolution.server';
import type {
  CallableGatewayCatalogExternalSource,
  CallableGatewayCatalogExternalWorkDecision,
} from "#/lib/ai/runtime-model-catalog.server";

type ChatCompletionBody = Record<string, unknown>;
type RequestedGatewayModel = {
  model: GatewayModel;
  shortcut: ModelRoutingShortcut;
};

export async function handleChatCompletion(
  body: ChatCompletionBody,
  context: {
    apiKeyId?: string;
    resolvedAutoModel?: string | null;
    apiKeyHash?: string;
    authorizeBeforeCatalogExternalWork?: (
      source: CallableGatewayCatalogExternalSource,
    ) => Promise<CallableGatewayCatalogExternalWorkDecision>;
    beforeAttempt?: ChatCompletionBeforeAttempt;
    beforeManagedProviderChannelFallback?: ChatCompletionBeforeManagedChannelFallback;
    requestSeed?: string;
    signal?: AbortSignal;
    userId?: string;
    workspaceId?: string | null;
  } = {},
) {
  const validation = validateChatCompletionRequest(body);

  if (!validation.ok) {
    return validation.response;
  }

  const resolution = context.resolvedAutoModel !== undefined
    ? { body, selectedModel: context.resolvedAutoModel }
    : await resolveChatAutoRouter(body);
  if (resolution instanceof Response) return resolution;
  const resolvedBody = resolution.body;
  const autoRoutedModel = resolution.selectedModel;
  const routingStrategy = autoRoutedModel ? "auto" as const : "direct" as const;

  const models = await readRequestedModels(resolvedBody, context);

  if (models.length === 0) {
    return openAIError(
      "The requested model is not available on this gateway.",
      400,
      "model_not_found",
    );
  }

  let response: Response | null = null;

  for (const [index, requested] of models.entries()) {
    if (context.signal?.aborted) return requestCancelledResponse();
    const modelBody = applyModelRoutingShortcut(
      {
        ...resolvedBody,
        model: requested.model.id,
      },
      requested.shortcut,
    );
    response = await createChatCompletionForModel(
      requested.model,
      modelBody,
      {
        ...context,
        requestSeed: context.requestSeed,
      },
    );

    if (context.signal?.aborted) return response;

    if (!shouldTryNextModel(response.status, index, models)) {
      return withModelFallbackHeaders(response, {
        modelCount: models.length,
        modelIndex: index,
        modelTrace: models.map((item) => item.model.id),
        selectedModel: requested.model.id,
        routingStrategy,
        autoRoutedModel,
      });
    }
  }

  return response!;
}

function requestCancelledResponse() {
  return openAIError(
    "Request cancelled.",
    499,
    "request_cancelled",
    "api_error",
  );
}

async function readRequestedModels(
  body: ChatCompletionBody,
  context: {
    apiKeyId?: string;
    apiKeyHash?: string;
    authorizeBeforeCatalogExternalWork?: (
      source: CallableGatewayCatalogExternalSource,
    ) => Promise<CallableGatewayCatalogExternalWorkDecision>;
    userId?: string;
    workspaceId?: string | null;
  },
) {
  const requested = readRequestedModelIds(body);
  const models: Array<RequestedGatewayModel> = [];
  const seen = new Set<string>();
  const { listCallableGatewayModels } =
    await import("#/lib/ai/runtime-model-catalog.server");
  const catalogContext = context.userId
      ? {
        apiKeyId: context.apiKeyId,
        apiKeyHash: context.apiKeyHash,
        userId: context.userId,
        workspaceId: context.workspaceId ?? null,
      }
    : null;
  const catalog = await listCallableGatewayModels(catalogContext, {
    authorizeBeforeExternalWork: context.authorizeBeforeCatalogExternalWork,
  });

  for (const modelId of requested) {
    const shortcut = readModelRoutingShortcut(modelId);
    const model = shortcut
      ? findGatewayModelInCatalog(modelId, catalog)
      : null;

    if (
      !model ||
      !supportsGatewayModelOutput(model, "text") ||
      !shortcut ||
      seen.has(model.id)
    ) {
      continue;
    }

    seen.add(model.id);
    models.push({ model, shortcut });
  }

  return models;
}

function shouldTryNextModel(
  status: number,
  index: number,
  models: Array<RequestedGatewayModel>,
) {
  return index < models.length - 1 && status >= 400;
}

function withModelFallbackHeaders(
  response: Response,
  routing: {
    modelCount: number;
    modelIndex: number;
    modelTrace: Array<string>;
    selectedModel: string;
    routingStrategy: RoutingStrategy;
    autoRoutedModel: string | null;
  },
) {
  const headers = new Headers(response.headers);
  headers.set("x-gateway-model", routing.selectedModel);
  headers.set("x-gateway-model-count", String(routing.modelCount));
  headers.set("x-gateway-model-index", String(routing.modelIndex));
  headers.set("x-gateway-model-trace", routing.modelTrace.join(","));
  headers.set("x-gateway-routing-strategy", routing.routingStrategy);

  if (routing.autoRoutedModel) {
    headers.set("x-gateway-auto-routed-model", routing.autoRoutedModel);
  }

  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
}
