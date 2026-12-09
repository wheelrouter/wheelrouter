import {
  listLatestModelAliasesForModel,
  resolveLatestModelAlias,
} from "#/lib/ai/model-latest-alias";
import { readModelRoutingShortcut } from "#/lib/ai/model-routing-shortcuts";
import { openaiGpt6Models } from "#/lib/ai/openai-gpt6";

export type ProviderId =
  | "anthropic"
  | "baidu"
  | "bytedance-seed"
  | "deepseek"
  | "gateway"
  | "gemini"
  | "groq"
  | "mistral"
  | "moonshotai"
  | "openai"
  | "openrouter"
  | "qwen"
  | "tencent"
  | "together"
  | "z-ai"
  | "xai";

export type UpstreamProviderId = Exclude<ProviderId, "gateway">;

export type ModelRoute = {
  provider: ProviderId;
  upstreamModel: string;
};

export type ModelInputModality = "file" | "image" | "text";
export type ModelOutputModality = "audio" | "embeddings" | "image" | "text";
export type ModelCategory =
  | "coding"
  | "fast"
  | "multimodal"
  | "reasoning"
  | "text";

export type ModelSupportedParameter =
  | "dimensions"
  | "encoding_format"
  | "frequency_penalty"
  | "logit_bias"
  | "logprobs"
  | "max_completion_tokens"
  | "max_tokens"
  | "min_p"
  | "parallel_tool_calls"
  | "presence_penalty"
  | "prediction"
  | "reasoning"
  | "response_format"
  | "repetition_penalty"
  | "seed"
  | "service_tier"
  | "stop"
  | "stream"
  | "stream_options"
  | "structured_outputs"
  | "temperature"
  | "tool_choice"
  | "tools"
  | "top_a"
  | "top_k"
  | "top_logprobs"
  | "top_p"
  | "verbosity";

export type GatewayModel = {
  id: string;
  name: string;
  ownedBy: string;
  provider: ProviderId;
  upstreamModel: string;
  categories: Array<ModelCategory>;
  fallbacks?: Array<ModelRoute>;
  capabilities: {
    contextWindow: number;
    input: Array<ModelInputModality>;
    output: Array<ModelOutputModality>;
    quantization?: "bf16" | "fp16" | "fp8" | "int8" | "int4" | "unknown";
  };
  supportedParameters: Array<ModelSupportedParameter>;
  pricing: {
    inputPerMillionUsd: number;
    longContext?: {
      inputMultiplier: number;
      outputMultiplier: number;
      promptTokenThreshold: number;
    };
    outputPerMillionUsd: number;
  };
  /** Upstream catalog publication timestamp in Unix milliseconds. */
  catalogCreatedAt?: number;
  billingMode?: "external_byok" | "platform";
};

export const gatewayModels: Array<GatewayModel & { provider: UpstreamProviderId }> = [
  {
    id: "openai/gpt-4.1-mini",
    name: "GPT-4.1 Mini",
    ownedBy: "openai",
    provider: "openai",
    upstreamModel: "gpt-4.1-mini",
    categories: ["coding", "fast", "multimodal", "text"],
    fallbacks: [
      {
        provider: "openai",
        upstreamModel: "gpt-4o-mini",
      },
    ],
    capabilities: {
      contextWindow: 1_047_576,
      input: ["text", "image"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "frequency_penalty",
      "logit_bias",
      "logprobs",
      "max_completion_tokens",
      "max_tokens",
      "parallel_tool_calls",
      "presence_penalty",
      "response_format",
      "seed",
      "stop",
      "stream",
      "stream_options",
      "temperature",
      "tool_choice",
      "tools",
      "top_logprobs",
      "top_p",
    ],
    pricing: {
      inputPerMillionUsd: 0.4,
      outputPerMillionUsd: 1.6,
    },
  },
  ...openaiGpt6Models,
  {
    id: "openai/gpt-5.6-sol",
    name: "GPT-5.6 Sol",
    ownedBy: "openai",
    provider: "openai",
    upstreamModel: "gpt-5.6-sol",
    categories: ["coding", "multimodal", "reasoning", "text"],
    capabilities: {
      contextWindow: 1_050_000,
      input: ["text", "image"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "max_completion_tokens",
      "parallel_tool_calls",
      "response_format",
      "stream",
      "stream_options",
      "structured_outputs",
      "tool_choice",
      "tools",
    ],
    pricing: {
      inputPerMillionUsd: 5,
      longContext: {
        inputMultiplier: 2,
        outputMultiplier: 1.5,
        promptTokenThreshold: 272_000,
      },
      outputPerMillionUsd: 30,
    },
  },
  {
    id: "openai/gpt-5.6-terra",
    name: "GPT-5.6 Terra",
    ownedBy: "openai",
    provider: "openai",
    upstreamModel: "gpt-5.6-terra",
    categories: ["coding", "fast", "multimodal", "reasoning", "text"],
    capabilities: {
      contextWindow: 1_050_000,
      input: ["text", "image"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "max_completion_tokens",
      "parallel_tool_calls",
      "response_format",
      "stream",
      "stream_options",
      "structured_outputs",
      "tool_choice",
      "tools",
    ],
    pricing: {
      inputPerMillionUsd: 2.5,
      longContext: {
        inputMultiplier: 2,
        outputMultiplier: 1.5,
        promptTokenThreshold: 272_000,
      },
      outputPerMillionUsd: 15,
    },
  },
  {
    id: "openai/gpt-4.1",
    name: "GPT-4.1",
    ownedBy: "openai",
    provider: "openai",
    upstreamModel: "gpt-4.1",
    categories: ["coding", "multimodal", "reasoning", "text"],
    capabilities: {
      contextWindow: 1_047_576,
      input: ["text", "image"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "frequency_penalty",
      "logit_bias",
      "logprobs",
      "max_completion_tokens",
      "max_tokens",
      "parallel_tool_calls",
      "presence_penalty",
      "response_format",
      "seed",
      "stop",
      "stream",
      "stream_options",
      "temperature",
      "tool_choice",
      "tools",
      "top_logprobs",
      "top_p",
    ],
    pricing: {
      inputPerMillionUsd: 2,
      outputPerMillionUsd: 8,
    },
  },
  {
    id: "openai/gpt-4o-mini",
    name: "GPT-4o Mini",
    ownedBy: "openai",
    provider: "openai",
    upstreamModel: "gpt-4o-mini",
    categories: ["fast", "multimodal", "text"],
    capabilities: {
      contextWindow: 128_000,
      input: ["text", "image"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "frequency_penalty",
      "logit_bias",
      "logprobs",
      "max_completion_tokens",
      "max_tokens",
      "parallel_tool_calls",
      "presence_penalty",
      "response_format",
      "seed",
      "stop",
      "stream",
      "stream_options",
      "temperature",
      "tool_choice",
      "tools",
      "top_logprobs",
      "top_p",
    ],
    pricing: {
      inputPerMillionUsd: 0.15,
      outputPerMillionUsd: 0.6,
    },
  },
  {
    id: "openai/text-embedding-3-small",
    name: "Text Embedding 3 Small",
    ownedBy: "openai",
    provider: "openai",
    upstreamModel: "text-embedding-3-small",
    categories: ["fast", "text"],
    capabilities: {
      contextWindow: 8_191,
      input: ["text"],
      output: ["embeddings"],
      quantization: "unknown",
    },
    supportedParameters: ["dimensions", "encoding_format"],
    pricing: {
      inputPerMillionUsd: 0.02,
      outputPerMillionUsd: 0,
    },
  },
  {
    id: "anthropic/claude-sonnet-5",
    name: "Claude Sonnet 5",
    ownedBy: "anthropic",
    provider: "anthropic",
    upstreamModel: "claude-sonnet-5",
    categories: ["coding", "multimodal", "reasoning", "text"],
    capabilities: {
      contextWindow: 1_000_000,
      input: ["text", "image"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "max_tokens",
      "max_completion_tokens",
      "stop",
      "stream",
      "tool_choice",
      "tools",
    ],
    pricing: {
      inputPerMillionUsd: 2,
      outputPerMillionUsd: 10,
    },
  },
  {
    id: "anthropic/claude-sonnet-4",
    name: "Claude Sonnet 4",
    ownedBy: "anthropic",
    provider: "anthropic",
    upstreamModel: "claude-sonnet-4-6",
    categories: ["coding", "multimodal", "reasoning", "text"],
    capabilities: {
      contextWindow: 200_000,
      input: ["text", "image"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "max_tokens",
      "max_completion_tokens",
      "stop",
      "temperature",
      "top_p",
    ],
    pricing: {
      inputPerMillionUsd: 3,
      outputPerMillionUsd: 15,
    },
  },
  {
    id: "anthropic/claude-opus-4.8",
    name: "Claude Opus 4.8",
    ownedBy: "anthropic",
    provider: "anthropic",
    upstreamModel: "claude-opus-4-8",
    categories: ["coding", "multimodal", "reasoning", "text"],
    capabilities: {
      contextWindow: 1_000_000,
      input: ["text", "image"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "max_tokens",
      "max_completion_tokens",
      "stop",
      "stream",
      "tool_choice",
      "tools",
    ],
    pricing: {
      inputPerMillionUsd: 5,
      outputPerMillionUsd: 25,
    },
  },
  {
    id: "gemini/gemini-2.5-flash",
    name: "Gemini 2.5 Flash",
    ownedBy: "google",
    provider: "gemini",
    upstreamModel: "gemini-2.5-flash",
    categories: ["fast", "multimodal", "reasoning", "text"],
    capabilities: {
      contextWindow: 1_000_000,
      input: ["text", "image"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "max_tokens",
      "max_completion_tokens",
      "response_format",
      "stop",
      "stream",
      "stream_options",
      "temperature",
      "tool_choice",
      "tools",
      "top_p",
    ],
    pricing: {
      inputPerMillionUsd: 0.3,
      outputPerMillionUsd: 2.5,
    },
  },
  {
    id: "mistral/mistral-medium-latest",
    name: "Mistral Medium",
    ownedBy: "mistral",
    provider: "mistral",
    upstreamModel: "mistral-medium-latest",
    categories: ["fast", "text"],
    capabilities: {
      contextWindow: 128_000,
      input: ["text"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "max_tokens",
      "max_completion_tokens",
      "response_format",
      "stop",
      "stream",
      "stream_options",
      "temperature",
      "tool_choice",
      "tools",
      "top_p",
    ],
    pricing: {
      inputPerMillionUsd: 0.4,
      outputPerMillionUsd: 2,
    },
  },
  {
    id: "deepseek/deepseek-v4.1-flash-1017",
    name: "DeepSeek V4.1 Flash",
    ownedBy: "deepseek",
    provider: "deepseek",
    upstreamModel: "deepseek-flash",
    billingMode: "external_byok",
    categories: ["coding", "fast", "reasoning", "text"],
    capabilities: {
      contextWindow: 1_048_576,
      input: ["text"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "max_tokens",
      "max_completion_tokens",
      "response_format",
      "stop",
      "stream",
      "stream_options",
      "temperature",
      "tool_choice",
      "tools",
      "top_p",
    ],
    pricing: {
      // The vendor doubles rates at peak hours. Publish the peak tariff for a
      // conservative estimate; this route requires an explicit user BYOK key.
      inputPerMillionUsd: 0.3,
      outputPerMillionUsd: 1.2,
    },
  },
  {
    id: "moonshotai/kimi-k3",
    name: "Kimi K3",
    ownedBy: "moonshotai",
    provider: "moonshotai",
    upstreamModel: "kimi-k3",
    billingMode: "external_byok",
    categories: ["coding", "reasoning", "text"],
    capabilities: {
      contextWindow: 262_144,
      input: ["text"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "max_tokens",
      "max_completion_tokens",
      "response_format",
      "stop",
      "stream",
      "stream_options",
      "temperature",
      "tool_choice",
      "tools",
      "top_p",
    ],
    pricing: {
      inputPerMillionUsd: 3,
      outputPerMillionUsd: 15,
    },
  },
  {
    id: "tencent/hy3",
    name: "Tencent Hy3",
    ownedBy: "tencent",
    provider: "tencent",
    upstreamModel: "hy3",
    billingMode: "external_byok",
    categories: ["coding", "reasoning", "text"],
    capabilities: {
      contextWindow: 131_072,
      input: ["text"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "max_tokens",
      "max_completion_tokens",
      "response_format",
      "stop",
      "stream",
      "stream_options",
      "temperature",
      "tool_choice",
      "tools",
      "top_p",
    ],
    pricing: {
      inputPerMillionUsd: 0.132,
      outputPerMillionUsd: 0.528,
    },
  },
  {
    id: "qwen/qwen3.8-2.4t-a95b",
    name: "Qwen3.8 2.4T A95B",
    ownedBy: "qwen",
    provider: "qwen",
    upstreamModel: "qwen3.8-2.4t-a95b",
    billingMode: "external_byok",
    categories: ["coding", "reasoning", "text"],
    capabilities: {
      contextWindow: 262_144,
      input: ["text"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "max_tokens",
      "max_completion_tokens",
      "response_format",
      "stop",
      "stream",
      "stream_options",
      "temperature",
      "tool_choice",
      "tools",
      "top_p",
    ],
    pricing: {
      // International list pricing is CNY. This conservative USD estimate
      // uses a dated FX snapshot plus a 10% buffer; this is an estimate for a
      // BYOK route, not a guaranteed settlement rate.
      inputPerMillionUsd: 2.5,
      outputPerMillionUsd: 7.5,
    },
  },
  {
    id: "z-ai/glm-5.3-flash",
    name: "GLM 5.3 Flash",
    ownedBy: "z-ai",
    provider: "z-ai",
    upstreamModel: "glm-5.3-flash",
    billingMode: "external_byok",
    categories: ["coding", "fast", "reasoning", "text"],
    capabilities: {
      contextWindow: 1_048_576,
      input: ["text"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "max_tokens",
      "max_completion_tokens",
      "response_format",
      "stop",
      "stream",
      "stream_options",
      "temperature",
      "tool_choice",
      "tools",
      "top_p",
    ],
    pricing: {
      inputPerMillionUsd: 0.15,
      outputPerMillionUsd: 0.5,
    },
  },
  {
    id: "moonshotai/kimi-k2.7-code",
    name: "Kimi K2.7 Code",
    ownedBy: "moonshotai",
    provider: "moonshotai",
    upstreamModel: "kimi-k2.7-code",
    billingMode: "external_byok",
    categories: ["coding", "multimodal", "reasoning", "text"],
    capabilities: {
      contextWindow: 262_144,
      input: ["text", "image"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "max_tokens",
      "max_completion_tokens",
      "response_format",
      "stop",
      "stream",
      "stream_options",
      "temperature",
      "tool_choice",
      "tools",
      "top_p",
    ],
    pricing: {
      inputPerMillionUsd: 0.95,
      outputPerMillionUsd: 4,
    },
  },
  {
    id: "moonshotai/kimi-k2.6",
    name: "Kimi K2.6",
    ownedBy: "moonshotai",
    provider: "moonshotai",
    upstreamModel: "kimi-k2.6",
    billingMode: "external_byok",
    categories: ["coding", "multimodal", "reasoning", "text"],
    capabilities: {
      contextWindow: 262_144,
      input: ["text", "image"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "max_tokens",
      "max_completion_tokens",
      "response_format",
      "stop",
      "stream",
      "stream_options",
      "temperature",
      "tool_choice",
      "tools",
      "top_p",
    ],
    pricing: {
      inputPerMillionUsd: 0.95,
      outputPerMillionUsd: 4,
    },
  },
  {
    id: "xai/grok-4.3",
    name: "Grok 4.3",
    ownedBy: "xai",
    provider: "xai",
    upstreamModel: "grok-4.3",
    categories: ["multimodal", "reasoning", "text"],
    capabilities: {
      contextWindow: 256_000,
      input: ["text", "image"],
      output: ["text"],
      quantization: "unknown",
    },
    supportedParameters: [
      "max_tokens",
      "max_completion_tokens",
      "response_format",
      "stop",
      "stream",
      "stream_options",
      "temperature",
      "top_p",
    ],
    pricing: {
      inputPerMillionUsd: 3,
      outputPerMillionUsd: 15,
    },
  },
  {
    id: "groq/openai-gpt-oss-120b",
    name: "GPT OSS 120B",
    ownedBy: "groq",
    provider: "groq",
    upstreamModel: "openai/gpt-oss-120b",
    categories: ["fast", "text"],
    capabilities: {
      contextWindow: 128_000,
      input: ["text"],
      output: ["text"],
      quantization: "fp16",
    },
    supportedParameters: [
      "max_tokens",
      "max_completion_tokens",
      "response_format",
      "stop",
      "stream",
      "stream_options",
      "temperature",
      "top_p",
    ],
    pricing: {
      inputPerMillionUsd: 0.15,
      outputPerMillionUsd: 0.75,
    },
  },
  {
    id: "together/llama-3.3-70b",
    name: "Llama 3.3 70B Turbo",
    ownedBy: "together",
    provider: "together",
    upstreamModel: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
    categories: ["fast", "text"],
    capabilities: {
      contextWindow: 128_000,
      input: ["text"],
      output: ["text"],
      quantization: "fp16",
    },
    supportedParameters: [
      "max_tokens",
      "max_completion_tokens",
      "response_format",
      "stop",
      "stream",
      "stream_options",
      "temperature",
      "top_p",
    ],
    pricing: {
      inputPerMillionUsd: 0.88,
      outputPerMillionUsd: 0.88,
    },
  },
] satisfies Array<GatewayModel>;

/**
 * Virtual model shown in the chat picker. It is not a real upstream — the
 * auto-router plugin intercepts requests for this id before provider routing
 * and resolves it to a concrete model at request time.
 */
export const AUTO_ROUTER_MODEL = {
  id: "gateway/auto",
  name: "Auto Router",
  ownedBy: "gateway",
  provider: "gateway" as const,
  upstreamModel: "gateway/auto",
  categories: ["fast", "reasoning", "text"] as Array<ModelCategory>,
  capabilities: {
    contextWindow: 1_000_000,
    input: ["text"] as Array<ModelInputModality>,
    output: ["text"] as Array<ModelOutputModality>,
  },
  supportedParameters: [
    "max_tokens",
    "stream",
    "temperature",
    "top_p",
  ] as Array<ModelSupportedParameter>,
  pricing: {
    inputPerMillionUsd: 0,
    outputPerMillionUsd: 0,
  },
} satisfies GatewayModel;

export const modelAliases = {
  auto: "openai/gpt-4.1-mini",
  "anthropic/claude-opus-4.1": "anthropic/claude-opus-4.8",
  "anthropic/latest": "anthropic/claude-sonnet-5",
  "anthropic/nitro": "anthropic/claude-sonnet-5",
  "deepseek/deepseek-v4-flash": "deepseek/deepseek-v4.1-flash-1017",
  "deepseek/deepseek-v4-pro": "deepseek/deepseek-v4.1-flash-1017",
  "deepseek/latest": "deepseek/deepseek-v4.1-flash-1017",
  "gemini/latest": "gemini/gemini-2.5-flash",
  "groq/latest": "groq/openai-gpt-oss-120b",
  "mistral/latest": "mistral/mistral-medium-latest",
  "moonshotai/latest": "moonshotai/kimi-k3",
  "qwen/latest": "qwen/qwen3.8-2.4t-a95b",
  "tencent/latest": "tencent/hy3",
  "z-ai/latest": "z-ai/glm-5.3-flash",
  "gpt-5.6": "openai/gpt-5.6-sol",
  "openai/gpt-5.6": "openai/gpt-5.6-sol",
  "openai/latest": "openai/gpt-6.1-sol",
  "openai/nitro": "openai/gpt-6.1-terra",
  "together/latest": "together/llama-3.3-70b",
  "xai/latest": "xai/grok-4.3",
} satisfies Record<string, string>;

const immutableModelPolicyAliases = {
  "anthropic/claude-opus-4.1": "anthropic/claude-opus-4.8",
  "deepseek/deepseek-v4-flash": "deepseek/deepseek-v4.1-flash-1017",
  "deepseek/deepseek-v4-pro": "deepseek/deepseek-v4.1-flash-1017",
} satisfies Record<string, string>;

export function canonicalizeModelPolicyId(modelId: string) {
  return (
    immutableModelPolicyAliases[
      modelId as keyof typeof immutableModelPolicyAliases
    ] ?? modelId
  );
}

export function isModelAllowedByPolicy(
  modelId: string,
  allowedModels: Array<string>,
) {
  const canonicalModelId = canonicalizeModelPolicyId(modelId);

  return allowedModels.some(
    (allowedModelId) =>
      canonicalizeModelPolicyId(allowedModelId) === canonicalModelId,
  );
}

export function getModelMaxInputPricePerMillionUsd(model: GatewayModel) {
  const longContext = model.pricing.longContext;

  return longContext
    ? model.pricing.inputPerMillionUsd * longContext.inputMultiplier
    : model.pricing.inputPerMillionUsd;
}

export function getModelMaxOutputPricePerMillionUsd(model: GatewayModel) {
  const longContext = model.pricing.longContext;

  return longContext
    ? model.pricing.outputPerMillionUsd * longContext.outputMultiplier
    : model.pricing.outputPerMillionUsd;
}

export function estimateModelCostMicroUsd(input: {
  completionTokens?: number;
  model: GatewayModel;
  promptTokens?: number;
}) {
  const promptTokens = input.promptTokens ?? 0;
  const completionTokens = input.completionTokens ?? 0;
  const longContext = input.model.pricing.longContext;
  const useLongContextPricing =
    longContext !== undefined &&
    promptTokens > longContext.promptTokenThreshold;
  const inputMultiplier = useLongContextPricing
    ? longContext.inputMultiplier
    : 1;
  const outputMultiplier = useLongContextPricing
    ? longContext.outputMultiplier
    : 1;
  const inputCost =
    promptTokens * input.model.pricing.inputPerMillionUsd * inputMultiplier;
  const outputCost =
    completionTokens *
    input.model.pricing.outputPerMillionUsd *
    outputMultiplier;

  return Math.round(inputCost + outputCost);
}

export function estimateModelMaxCompletionTokens(model: GatewayModel) {
  // Providers do not always expose a distinct completion cap. Publish a
  // conservative, deterministic hint so clients can preflight request size
  // without assuming the full context window is available for generated text.
  return Math.min(16_384, Math.floor(model.capabilities.contextWindow / 2));
}

export function findGatewayModel(modelId: unknown) {
  return findGatewayModelInCatalog(modelId, gatewayModels);
}

export function findGatewayModelInCatalog(
  modelId: unknown,
  models: ReadonlyArray<GatewayModel>,
) {
  if (typeof modelId !== "string") {
    return null;
  }

  // Virtual models are resolved by the plugin pipeline, not by catalog lookup.
  if (modelId === AUTO_ROUTER_MODEL.id) {
    return null;
  }

  const shortcut = readModelRoutingShortcut(modelId);
  const requestedModelId = shortcut?.modelId ?? modelId;

  // A concrete model id whose slug happens to end in `-latest` (e.g.
  // `mistral/mistral-medium-latest`) must win over alias reinterpretation, so
  // only treat the request as a `-latest` alias when it is not itself a known
  // concrete model.
  const concreteModel = models.find(
    (model) =>
      model.id === requestedModelId || model.upstreamModel === requestedModelId,
  );

  if (concreteModel) {
    return concreteModel;
  }

  const resolvedModelId =
    modelAliases[requestedModelId as keyof typeof modelAliases] ??
    // Dynamic OpenRouter `~vendor/...-latest` (and plain `vendor/...-latest`)
    // resolution to the newest concrete model, applied before routing. Unknown
    // aliases fall through to the requested id so the normal not-found path
    // still returns null (and callers can 404).
    resolveLatestModelAlias(requestedModelId, models) ??
    requestedModelId;

  return (
    models.find(
      (model) =>
        model.id === resolvedModelId || model.upstreamModel === resolvedModelId,
    ) ?? null
  );
}

export function supportsGatewayModelOutput(
  model: GatewayModel,
  output: ModelOutputModality,
) {
  return model.capabilities.output.includes(output);
}

export function getModelPath(model: GatewayModel) {
  const [provider, modelSlug] = model.id.split("/");

  return `/models/${provider}/${modelSlug}`;
}

export type ModelCatalogFilter = {
  allowedModels?: Array<string>;
  categories?: Array<ModelCategory>;
  inputModalities?: Array<ModelInputModality> | "all";
  maxInputPricePerMillionUsd?: number;
  maxOutputPricePerMillionUsd?: number;
  minContextWindow?: number;
  outputModalities?: Array<ModelOutputModality> | "all";
  providers?: Array<ProviderId>;
  query?: string;
  supportedParameters?: Array<ModelSupportedParameter>;
};

export function listOpenAICompatibleModels(
  filter: ModelCatalogFilter = {},
  catalog: ReadonlyArray<GatewayModel> = gatewayModels,
) {
  const models = filterGatewayModels(filter, catalog);

  return {
    object: "list",
    data: models.map(toOpenRouterModel),
  };
}

export function countOpenAICompatibleModels(
  filter: ModelCatalogFilter = {},
  catalog: ReadonlyArray<GatewayModel> = gatewayModels,
) {
  const models = filterGatewayModels(filter, catalog);
  const providers = new Set(models.map((model) => model.provider));

  return {
    data: {
      count: models.length,
      total: catalog.length,
      filtered: Boolean(
        filter.allowedModels?.length ||
        filter.categories?.length ||
        filter.inputModalities ||
        filter.maxInputPricePerMillionUsd !== undefined ||
        filter.maxOutputPricePerMillionUsd !== undefined ||
        filter.minContextWindow !== undefined ||
        filter.outputModalities ||
        filter.providers?.length ||
        filter.query ||
        filter.supportedParameters?.length,
      ),
      aliases: Object.keys(modelAliases).length,
      providers: providers.size,
    },
  };
}

function filterGatewayModels(
  filter: ModelCatalogFilter,
  catalog: ReadonlyArray<GatewayModel>,
) {
  let models =
    filter.allowedModels && filter.allowedModels.length > 0
      ? catalog.filter((model) => filter.allowedModels?.includes(model.id))
      : [...catalog];

  if (filter.outputModalities && filter.outputModalities !== "all") {
    const requested = new Set(filter.outputModalities);
    models = models.filter((model) =>
      model.capabilities.output.some((modality) => requested.has(modality)),
    );
  }

  if (filter.inputModalities && filter.inputModalities !== "all") {
    const requested = new Set(filter.inputModalities);
    models = models.filter((model) =>
      model.capabilities.input.some((modality) => requested.has(modality)),
    );
  }

  if (filter.categories && filter.categories.length > 0) {
    const requested = new Set(filter.categories);
    models = models.filter((model) =>
      model.categories.some((category) => requested.has(category)),
    );
  }

  if (filter.maxInputPricePerMillionUsd !== undefined) {
    models = models.filter(
      (model) =>
        getModelMaxInputPricePerMillionUsd(model) <=
        filter.maxInputPricePerMillionUsd!,
    );
  }

  if (filter.maxOutputPricePerMillionUsd !== undefined) {
    models = models.filter(
      (model) =>
        getModelMaxOutputPricePerMillionUsd(model) <=
        filter.maxOutputPricePerMillionUsd!,
    );
  }

  if (filter.minContextWindow !== undefined) {
    models = models.filter(
      (model) => model.capabilities.contextWindow >= filter.minContextWindow!,
    );
  }

  if (filter.providers && filter.providers.length > 0) {
    const requested = new Set(filter.providers);
    models = models.filter((model) => {
      const providers = new Set([
        model.provider,
        ...(model.fallbacks?.map((fallback) => fallback.provider) ?? []),
      ]);

      return Array.from(requested).some((provider) =>
        (providers as Set<ProviderId>).has(provider),
      );
    });
  }

  if (filter.query) {
    const query = normalizeSearchText(filter.query);
    models = models.filter((model) => {
      // Keep search deterministic and server-side so public catalog pages,
      // model count preflights, and API clients all agree on what "matching"
      // means. This mirrors the OpenRouter model discovery workflow without
      // requiring clients to download the whole catalog first.
      const searchableText = normalizeSearchText(
        [
          model.id,
          model.name,
          model.ownedBy,
          model.provider,
          model.upstreamModel,
          ...model.categories,
          ...model.capabilities.input,
          ...model.capabilities.output,
        ].join(" "),
      );

      return searchableText.includes(query);
    });
  }

  if (filter.supportedParameters && filter.supportedParameters.length > 0) {
    const requested = new Set(filter.supportedParameters);
    models = models.filter((model) =>
      // OpenRouter-style parameter filtering is an AND preflight: if an app
      // requires tools and response_format, every returned model must support
      // both so request builders can fail before sending a generation.
      Array.from(requested).every((parameter) =>
        (model.supportedParameters as Array<ModelSupportedParameter>).includes(
          parameter,
        ),
      ),
    );
  }

  return models;
}

function normalizeSearchText(input: string) {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function toOpenRouterModel(model: GatewayModel) {
  const staticAliases = Object.entries(modelAliases)
    .filter(([, targetModelId]) => targetModelId === model.id)
    .map(([alias]) => alias);
  const dynamicLatestAliases = listLatestModelAliasesForModel(
    model,
    gatewayModels,
  );
  const aliases = Array.from(
    new Set([...staticAliases, ...dynamicLatestAliases]),
  );
  const inputModalities = model.capabilities.input;
  const outputModalities = model.capabilities.output;
  const maxCompletionTokens = estimateModelMaxCompletionTokens(model);

  return {
    id: model.id,
    name: model.name,
    description: `${model.name} via ${providerDisplayName(model.provider)}.`,
    object: "model",
    created: 0,
    owned_by: model.ownedBy,
    aliases,
    canonical_slug: model.id,
    hugging_face_id: null,
    knowledge_cutoff: null,
    expiration_date: null,
    default_parameters: null,
    supported_voices: null,
    context_length: model.capabilities.contextWindow,
    context_window: model.capabilities.contextWindow,
    architecture: {
      input_modalities: inputModalities,
      output_modalities: outputModalities,
      modality: `${inputModalities.join("+")}->${outputModalities.join("+")}`,
      tokenizer: "unknown",
      instruct_type: null,
    },
    top_provider: {
      context_length: model.capabilities.contextWindow,
      max_completion_tokens: maxCompletionTokens,
      is_moderated: false,
    },
    per_request_limits: {
      // This is a catalog hint, not the sole enforcement layer. Actual
      // request authorization still happens in routing, credits, and quota
      // checks so policy can evolve independently from public metadata.
      prompt_tokens: model.capabilities.contextWindow,
      completion_tokens: maxCompletionTokens,
      total_tokens: model.capabilities.contextWindow,
    },
    categories: model.categories,
    supported_parameters: model.supportedParameters,
    links: {
      details: `/api/v1/models/${model.id}/endpoints`,
    },
    pricing: {
      prompt: pricePerTokenString(model.pricing.inputPerMillionUsd),
      completion: pricePerTokenString(model.pricing.outputPerMillionUsd),
      long_context: model.pricing.longContext
        ? {
            prompt_token_threshold:
              model.pricing.longContext.promptTokenThreshold,
            input_per_million_usd: getModelMaxInputPricePerMillionUsd(model),
            output_per_million_usd: getModelMaxOutputPricePerMillionUsd(model),
          }
        : null,
      request: "0",
      image: "0",
      image_output: "0",
      image_token: "0",
      audio: "0",
      audio_output: "0",
      input_audio_cache: "0",
      input_cache_read: "0",
      input_cache_write: "0",
      web_search: "0",
      internal_reasoning: "0",
      discount: 0,
      input_per_million_usd: model.pricing.inputPerMillionUsd,
      output_per_million_usd: model.pricing.outputPerMillionUsd,
    },
    capabilities: model.capabilities,
  };
}

function pricePerTokenString(perMillionUsd: number) {
  return (perMillionUsd / 1_000_000)
    .toFixed(10)
    .replace(/0+$/, "")
    .replace(/\.$/, ".0");
}

function providerDisplayName(provider: ProviderId) {
  const names: Record<ProviderId, string> = {
    anthropic: "Anthropic",
    baidu: "Baidu Qianfan",
    "bytedance-seed": "ByteDance Seed",
    deepseek: "DeepSeek",
    gateway: "WheelRouter",
    gemini: "Google Gemini",
    groq: "Groq",
    mistral: "Mistral",
    moonshotai: "Moonshot AI",
    openai: "OpenAI",
    openrouter: "OpenRouter",
    qwen: "Alibaba Qwen",
    tencent: "Tencent Hunyuan",
    together: "Together AI",
    "z-ai": "Z.ai (Zhipu)",
    xai: "xAI",
  };

  return names[provider];
}
