import { filterPlatformCallableModels } from "#/lib/platform-model-policy.server";
import { createHash } from "node:crypto";

import { isModelAllowedByPolicy } from "#/lib/ai/models";
import type {
  GatewayModel,
  ModelCategory,
  ModelInputModality,
  ModelSupportedParameter,
} from "#/lib/ai/models";
import type {
  RuntimeCatalogGatewayModel,
  RuntimeModelCatalogContext,
  RuntimeModelCatalogSource,
} from "#/lib/ai/runtime-model-catalog";
import { findByokCatalogCredentials } from "#/lib/byok.server";
import {
  readOpenRouterDiscoveryModels,
  type OpenRouterDiscoveryModel,
} from "#/lib/openrouter-discovery-catalog";

const DEFAULT_OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
const CACHE_TTL_MS = 5 * 60_000;
const catalogCache = new Map<
  string,
  {
    expiresAt: number;
    fetchedAt: string;
    models: Array<RuntimeCatalogGatewayModel>;
  }
>();

export function resetOpenRouterRuntimeModelCatalogCache() {
  catalogCache.clear();
}

const supportedParameters = new Set<ModelSupportedParameter>([
  "dimensions",
  "encoding_format",
  "frequency_penalty",
  "logit_bias",
  "logprobs",
  "max_completion_tokens",
  "max_tokens",
  "min_p",
  "parallel_tool_calls",
  "presence_penalty",
  "prediction",
  "reasoning",
  "response_format",
  "repetition_penalty",
  "seed",
  "service_tier",
  "stop",
  "stream",
  "stream_options",
  "structured_outputs",
  "temperature",
  "tool_choice",
  "tools",
  "top_a",
  "top_k",
  "top_logprobs",
  "top_p",
  "verbosity",
]);

export const openRouterRuntimeModelCatalogSource = {
  id: "openrouter",
  listModels: async (context: RuntimeModelCatalogContext) =>
    (await listOpenRouterByokModelCatalog(context)).models,
} satisfies RuntimeModelCatalogSource;

export async function listOpenRouterByokModelCatalog(
  context: RuntimeModelCatalogContext,
) {
  const credentials = await findByokCatalogCredentials({
    apiKeyHash: context.apiKeyHash,
    provider: "openrouter",
    userId: context.userId,
    workspaceId: context.workspaceId,
  });
  if (credentials.length === 0) {
    return { inputRows: 0, models: [], rowsDeduplicated: 0 };
  }

  const catalog = new Map<string, RuntimeCatalogGatewayModel>();
  let inputRows = 0;
  let baseUrl: string;
  try {
    baseUrl = readOpenRouterBaseUrl();
  } catch {
    return { inputRows: 0, models: [], rowsDeduplicated: 0 };
  }

  for (const credential of credentials) {
    // A credential row keeps its id when its secret is rotated. Include a
    // one-way secret fingerprint so the old OpenRouter account's catalog can
    // never be served for the replacement key during the cache TTL.
    const credentialFingerprint = createHash("sha256")
      .update(credential.apiKey)
      .digest("hex");
    const cacheKey = `${baseUrl}:${credential.id}:${credentialFingerprint}`;
    const cached = catalogCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      const allowedModels = filterAllowedModels(
        cached.models,
        credential.allowedModels,
      );
      inputRows += allowedModels.length;
      for (const model of allowedModels) {
        catalog.set(model.id, model);
      }
      continue;
    }

    try {
      const response = await fetch(joinUrl(baseUrl, "/models/user"), {
        headers: {
          accept: "application/json",
          // Avoid compressed catalog bodies being misdecoded by HTTP proxies.
          "accept-encoding": "identity",
          authorization: `Bearer ${credential.apiKey}`,
        },
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) continue;

      const fetchedAt = new Date().toISOString();
      const models = readOpenRouterDiscoveryModels(
        await response.json(),
      ).flatMap((model) => {
        const mapped = toOpenRouterByokGatewayModel(model);
        return mapped ? [{ ...mapped, catalogObservedAt: fetchedAt }] : [];
      });
      catalogCache.set(cacheKey, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        fetchedAt,
        models,
      });
      const allowedModels = filterAllowedModels(
        models,
        credential.allowedModels,
      );
      inputRows += allowedModels.length;
      for (const model of allowedModels) {
        catalog.set(model.id, model);
      }
    } catch {
      // A catalog failure must fail closed: the static 18-model registry stays
      // available, while remote rows are never presented as callable.
    }
  }

  return {
    inputRows,
    models: Array.from(catalog.values()),
    rowsDeduplicated: inputRows - catalog.size,
  };
}

export function toOpenRouterByokGatewayModel(
  model: OpenRouterDiscoveryModel,
): GatewayModel | null {
  const isEmbedding =
    model.architecture.outputModalities.includes("embeddings");
  if (
    !model.architecture.inputModalities.includes("text") ||
    (!isEmbedding && !model.architecture.outputModalities.includes("text")) ||
    (model.expirationDate && Date.parse(model.expirationDate) <= Date.now())
  ) {
    return null;
  }

  const inputPerToken = readNonNegativePrice(model.pricing.prompt);
  const outputPerToken = isEmbedding
    ? 0
    : readNonNegativePrice(model.pricing.completion);
  if (inputPerToken === null || outputPerToken === null) return null;

  const input = model.architecture.inputModalities.filter(
    (modality): modality is ModelInputModality =>
      modality === "file" || modality === "image" || modality === "text",
  );

  return {
    billingMode: "external_byok",
    catalogCreatedAt: model.created * 1000,
    capabilities: {
      contextWindow: model.contextLength,
      input,
      output: isEmbedding ? ["embeddings"] : ["text"],
      quantization: "unknown",
    },
    categories: inferCategories(model),
    id: model.id,
    name: model.name,
    ownedBy: model.id.split("/")[0] || "openrouter",
    pricing: {
      inputPerMillionUsd: inputPerToken * 1_000_000,
      outputPerMillionUsd: outputPerToken * 1_000_000,
    },
    provider: "openrouter",
    supportedParameters: model.supportedParameters.filter(
      (parameter): parameter is ModelSupportedParameter =>
        supportedParameters.has(parameter as ModelSupportedParameter),
    ),
    upstreamModel: model.id,
  };
}

function filterAllowedModels(
  models: Array<RuntimeCatalogGatewayModel>,
  allowedModels: Array<string> | null,
) {
  return filterPlatformCallableModels(allowedModels
    ? models.filter((model) => isModelAllowedByPolicy(model.id, allowedModels))
    : models);
}

function inferCategories(model: OpenRouterDiscoveryModel) {
  const text = `${model.id} ${model.name}`.toLowerCase();
  const categories = new Set<ModelCategory>(["text"]);
  if (/code|coder|devstral|codestral/.test(text)) categories.add("coding");
  if (/flash|mini|nano|haiku|turbo|instant/.test(text)) categories.add("fast");
  if (/reason|thinking|deepseek|o[1-9](?:-|$)/.test(text)) {
    categories.add("reasoning");
  }
  if (model.architecture.inputModalities.includes("image")) {
    categories.add("multimodal");
  }
  return Array.from(categories);
}

function readNonNegativePrice(value: unknown) {
  const parsed = typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function readOpenRouterBaseUrl() {
  const raw = process.env.OPENROUTER_BASE_URL?.trim();
  const url = new URL(raw || DEFAULT_OPENROUTER_BASE_URL);
  const isLoopback = ["127.0.0.1", "::1", "localhost"].includes(url.hostname);
  if (url.protocol !== "https:" && !isLoopback) {
    throw new Error(
      "OPENROUTER_BASE_URL must use HTTPS unless it targets loopback.",
    );
  }
  return url.toString().replace(/\/$/, "");
}

function joinUrl(baseUrl: string, path: string) {
  return `${baseUrl.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
}
