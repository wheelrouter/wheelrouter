import { requestSub2ApiProvider } from '#/lib/sub2api.server';
import { getGpt6ChatRequestError, normalizeGpt6ChatBody } from "#/lib/ai/openai-gpt6";
import type { ModelRoute, ProviderId } from "#/lib/ai/models";
import { createAnthropicChatCompletion } from "#/lib/ai/providers/anthropic.server";
import {
  createOpenAIChatCompletion,
  createOpenAICompatibleChatCompletion,
} from "#/lib/ai/providers/openai.server";
import { openAIError } from "#/lib/gateway-core/openai-compatible";
import {
  enforceStructuredOutputConformance,
  readStructuredOutputSpec,
  readUnsupportedStructuredOutputSchema,
} from "#/lib/gateway-core/structured-output-conformance";
import { verifyStructuredOutputStream } from "#/lib/gateway-core/structured-output-stream";

type ChatCompletionAdapterInput = {
  body: Record<string, unknown>;
  gatewayModelId: string;
  route: ModelRoute;
  signal?: AbortSignal;
  supportedParameters?: readonly string[];
  byokCredential?: {
    apiKey: string;
  } | null;
  managedProviderChannel?: {
    apiKey: string;
    baseUrl: string;
  } | null;
};

type OpenAICompatibleProviderConfig = {
  apiKeyEnv: string;
  baseUrlEnv: string;
  defaultBaseUrl: string;
  providerName: string;
};

const openAICompatibleProviders = {
  baidu: {
    apiKeyEnv: "QIANFAN_API_KEY",
    baseUrlEnv: "QIANFAN_BASE_URL",
    defaultBaseUrl: "https://qianfan.baidubce.com/v2",
    providerName: "Baidu Qianfan",
  },
  "bytedance-seed": {
    apiKeyEnv: "ARK_API_KEY",
    baseUrlEnv: "ARK_BASE_URL",
    defaultBaseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    providerName: "ByteDance Seed",
  },
  deepseek: {
    apiKeyEnv: "DEEPSEEK_API_KEY",
    baseUrlEnv: "DEEPSEEK_BASE_URL",
    defaultBaseUrl: "https://api.deepseek.com",
    providerName: "DeepSeek",
  },
  gemini: {
    apiKeyEnv: "GEMINI_API_KEY",
    baseUrlEnv: "GEMINI_BASE_URL",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    providerName: "Google Gemini",
  },
  groq: {
    apiKeyEnv: "GROQ_API_KEY",
    baseUrlEnv: "GROQ_BASE_URL",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    providerName: "Groq",
  },
  mistral: {
    apiKeyEnv: "MISTRAL_API_KEY",
    baseUrlEnv: "MISTRAL_BASE_URL",
    defaultBaseUrl: "https://api.mistral.ai/v1",
    providerName: "Mistral AI",
  },
  moonshotai: {
    apiKeyEnv: "MOONSHOT_API_KEY",
    baseUrlEnv: "MOONSHOT_BASE_URL",
    defaultBaseUrl: "https://api.moonshot.ai/v1",
    providerName: "Moonshot AI",
  },
  openrouter: {
    apiKeyEnv: "OPENROUTER_API_KEY",
    baseUrlEnv: "OPENROUTER_BASE_URL",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    providerName: "OpenRouter",
  },
  qwen: {
    apiKeyEnv: "DASHSCOPE_API_KEY",
    baseUrlEnv: "DASHSCOPE_BASE_URL",
    defaultBaseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    providerName: "Alibaba Qwen",
  },
  tencent: {
    apiKeyEnv: "HUNYUAN_API_KEY",
    baseUrlEnv: "HUNYUAN_BASE_URL",
    defaultBaseUrl: "https://tokenhub-intl.tencentmaas.com/v1",
    providerName: "Tencent TokenHub",
  },
  together: {
    apiKeyEnv: "TOGETHER_API_KEY",
    baseUrlEnv: "TOGETHER_BASE_URL",
    defaultBaseUrl: "https://api.together.xyz/v1",
    providerName: "Together AI",
  },
  "z-ai": {
    apiKeyEnv: "ZAI_API_KEY",
    baseUrlEnv: "ZAI_BASE_URL",
    defaultBaseUrl: "https://api.z.ai/api/paas/v4",
    providerName: "Zhipu AI",
  },
  xai: {
    apiKeyEnv: "XAI_API_KEY",
    baseUrlEnv: "XAI_BASE_URL",
    defaultBaseUrl: "https://api.x.ai/v1",
    providerName: "xAI",
  },
} satisfies Partial<Record<ProviderId, OpenAICompatibleProviderConfig>>;

export function listChatCompletionAdapterProviders() {
  return [
    "anthropic",
    "baidu",
    "bytedance-seed",
    "deepseek",
    "gemini",
    "groq",
    "mistral",
    "moonshotai",
    "openai",
    "openrouter",
    "qwen",
    "tencent",
    "together",
    "z-ai",
    "xai",
  ] satisfies Array<ProviderId>;
}

export async function executeChatCompletionRoute(
  input: ChatCompletionAdapterInput,
) {
  if (input.route.provider === "openai") {
    const compatibilityError = getGpt6ChatRequestError(input.body, input.route.upstreamModel);
    if (compatibilityError) return compatibilityError;
  }
  if (input.body.stream === true) {
    const unsupported = readUnsupportedStructuredOutputSchema(readStructuredOutputSpec(input.body));
    if (unsupported) {
      return openAIError(unsupported, 400, "unsupported_streaming_json_schema", "invalid_request_error", "response_format.json_schema.schema");
    }
  }
  const upstreamBody = toProviderChatCompletionBody(input.body, {
    model: input.route.upstreamModel,
    provider: input.route.provider,
    supportedParameters: input.supportedParameters,
  });
  const byokCredential = input.byokCredential ?? null;

  const response = await dispatchChatCompletionRoute(
    input.route.provider,
    upstreamBody,
    byokCredential,
    input.managedProviderChannel ?? null,
    input.gatewayModelId,
    input.signal,
  );

  // Gateway-side structured-output safety net. The request validator only
  // checks the response_format *shape*; here we verify the provider's response
  // actually conforms (valid JSON for json_object, schema-valid for
  // json_schema). Provider-neutral conformance logic lives in gateway-core; the
  // adapter only owns extracting the body and shaping the error response.
  return verifyStructuredOutputResponse(input.body, response, input.signal);
}

async function dispatchChatCompletionRoute(
  provider: ModelRoute["provider"],
  upstreamBody: Record<string, unknown>,
  byokCredential: { apiKey: string } | null,
  managedProviderChannel: { apiKey: string; baseUrl: string } | null,
  gatewayModelId: string,
  signal?: AbortSignal,
) {
  const openAICompatibleCredential = managedProviderChannel ?? byokCredential;

  if (provider !== "openai" && !managedProviderChannel) {
    const bridged = await requestSub2ApiProvider({
      provider, endpointPath: "chat/completions", body: upstreamBody,
      apiKeyOverride: isOpenAICompatibleProvider(provider)
        ? openAICompatibleCredential?.apiKey
        : byokCredential?.apiKey,
      signal,
    });
    if (bridged) return bridged;
  }
  switch (provider) {
    case "openai":
      if (managedProviderChannel) {
        return createOpenAICompatibleChatCompletion({
          apiKeyEnv: "OPENAI_API_KEY",
          apiKeyOverride: managedProviderChannel.apiKey,
          baseUrl: managedProviderChannel.baseUrl,
          body: upstreamBody,
          providerName: "OpenAI",
          signal,
        });
      }
      return createOpenAIChatCompletion(upstreamBody, {
        apiKeyOverride: byokCredential?.apiKey,
        signal,
      });
    case "anthropic":
      return createAnthropicChatCompletion(upstreamBody, gatewayModelId, {
        apiKeyOverride:
          managedProviderChannel?.apiKey ?? byokCredential?.apiKey,
        baseUrlOverride: managedProviderChannel?.baseUrl,
        signal,
      });
    case "baidu":
    case "bytedance-seed":
    case "deepseek":
    case "gemini":
    case "groq":
    case "mistral":
    case "moonshotai":
    case "openrouter":
    case "qwen":
    case "tencent":
    case "together":
    case "z-ai":
    case "xai":
      return createOpenAICompatibleProviderCompletion(provider, upstreamBody, {
        apiKeyOverride: openAICompatibleCredential?.apiKey,
        baseUrlOverride: managedProviderChannel?.baseUrl,
        signal,
      });
    case "gateway":
      return Promise.resolve(
        openAIError(
          "The gateway provider cannot be dispatched directly for chat completions.",
          400,
          "unsupported_gateway_provider",
          "invalid_request_error",
          "model",
        ),
      );
  }
}

function isOpenAICompatibleProvider(
  provider: ModelRoute["provider"],
): provider is "openai" | keyof typeof openAICompatibleProviders {
  return provider === "openai" || provider in openAICompatibleProviders;
}

async function verifyStructuredOutputResponse(
  requestBody: Record<string, unknown>,
  response: Response,
  signal?: AbortSignal,
) {
  const spec = readStructuredOutputSpec(requestBody);
  if (!spec || !response.ok) {
    return response;
  }

  if (response.headers.get("content-type")?.includes("text/event-stream")) {
    if (!response.body) {
      return structuredOutputError(response, "The structured response stream contained no body.", "structured_output_incomplete");
    }
    return verifyStructuredOutputStream(response, spec, signal);
  }

  if (requestBody.stream === true) {
    return structuredOutputError(response, "The provider did not return the requested SSE response protocol.", "structured_output_invalid_stream");
  }

  if (!response.headers.get("content-type")?.includes("application/json")) {
    return response;
  }

  let parsed: unknown;

  try {
    parsed = await response.clone().json();
  } catch {
    // A JSON content-type that does not parse is itself a malformed response
    // when structured output was requested; surface it rather than forwarding.
    return structuredOutputError(
      response,
      "The model response could not be parsed as JSON, but the request required a JSON-formatted response.",
      "structured_output_not_json",
    );
  }

  const conformance = enforceStructuredOutputConformance(requestBody, parsed);

  if (conformance.ok) {
    // Conformant: pass through, flagging that the gateway verified it so
    // downstream observability can distinguish enforced responses.
    const headers = new Headers(response.headers);
    headers.set("x-gateway-structured-output", "verified");

    return new Response(response.body, {
      headers,
      status: response.status,
      statusText: response.statusText,
    });
  }

  return structuredOutputError(response, conformance.message, conformance.code);
}

function structuredOutputError(
  upstream: Response,
  message: string,
  code: string,
) {
  // 502: the upstream returned a syntactically fine response that violates the
  // structured-output contract the gateway promised the caller. Preserve
  // routing/provider headers so observability still sees which route produced
  // the non-conformant output.
  const response = openAIError(message, 502, code, "api_error");

  for (const [key, value] of upstream.headers.entries()) {
    if (key.toLowerCase().startsWith("x-gateway-")) {
      response.headers.set(key, value);
    }
  }

  response.headers.set("x-gateway-structured-output", "rejected");

  return response;
}

// Pure capability gate: an OpenAI-standard passthrough control is forwarded
// upstream only when the target model's catalog `supported_parameters` declares
// support for it. Fail-closed: no capability info => never forward. Keeping this
// generic (string in, boolean out) makes it provider-neutral and unit-testable.
export function shouldForwardParam(
  paramName: string,
  supportedParameters?: ReadonlyArray<string>,
): boolean {
  if (!supportedParameters) {
    return false
  }

  return supportedParameters.includes(paramName)
}

export function toProviderChatCompletionBody(
  body: Record<string, unknown>,
  overrides: {
    model: string;
    provider?: ModelRoute["provider"];
    supportedParameters?: readonly string[];
  },
) {
  // OpenRouter-style gateway controls influence routing inside this service.
  // Parameters that are not yet certified in the public model catalog are also
  // stripped here: callers may send them for OpenRouter compatibility and
  // `provider.require_parameters` can preflight them, but adapters must not
  // claim provider support by leaking unverified controls upstream.
  //
  // Exception: a small allow-list of OpenAI-standard / sampling controls
  // (`reasoning` / `reasoning_effort`, `prompt_cache_key`, `top_k`, `min_p`) is
  // capability-gated below and re-injected only when the model's
  // `supported_parameters` declares support.
  const {
    cache_control: _cacheControl,
    debug: _debug,
    image_config: _imageConfig,
    include_reasoning: _includeReasoning,
    max_tool_calls: _maxToolCalls,
    modalities: _modalities,
    min_p: minP,
    models: _models,
    plugins: _plugins,
    prompt_cache_key: promptCacheKey,
    prediction: _prediction,
    provider: _provider,
    reasoning: _reasoning,
    reasoning_effort: _reasoningEffort,
    repetition_penalty: _repetitionPenalty,
    route: _route,
    service_tier: _serviceTier,
    session_id: _sessionId,
    stop_server_tools_when: _stopServerToolsWhen,
    structured_outputs: _structuredOutputs,
    top_a: _topA,
    top_k: topK,
    trace: _trace,
    transforms: _transforms,
    usage: _usage,
    verbosity: _verbosity,
    web_search_options: _webSearchOptions,
    ...providerBody
  } = body;

  let normalizedBody: Record<string, unknown> = {
    ...providerBody,
    model: overrides.model,
  };

  for (const parameter of ["reasoning", "reasoning_effort", "prompt_cache_key", "top_k", "min_p"]) {
    const capability = parameter === "reasoning_effort" ? "reasoning" : parameter;
    if (shouldForwardParam(capability, overrides.supportedParameters) && body[parameter] !== undefined) {
      normalizedBody[parameter] = body[parameter];
    }
  }

  if (
    overrides.model === "gpt-5.6-sol" ||
    overrides.model === "gpt-5.6-terra"
  ) {
    const {
      max_tokens: maxTokens,
      temperature: _temperature,
      top_p: _topP,
      ...gpt56Body
    } = normalizedBody;
    normalizedBody = {
      ...gpt56Body,
      ...(gpt56Body.max_completion_tokens === undefined &&
      typeof maxTokens === "number"
        ? { max_completion_tokens: maxTokens }
        : {}),
    };
  }

  if (!overrides.provider || overrides.provider === "openai") {
    normalizedBody = normalizeGpt6ChatBody(normalizedBody, body, overrides.model);
  }
  if (normalizedBody.stream === true) {
    return {
      ...normalizedBody,
      stream_options: {
        ...(isRecord(normalizedBody.stream_options)
          ? normalizedBody.stream_options
          : {}),
        // OpenRouter now treats usage inclusion as the default. Ask
        // OpenAI-compatible upstreams for their terminal usage chunk so gateway
        // streaming responses have the same accounting signal whenever the
        // provider supports it.
        include_usage: true,
      },
    };
  }

  return normalizedBody;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return Boolean(input) && typeof input === "object" && !Array.isArray(input);
}

function createOpenAICompatibleProviderCompletion(
  providerId: keyof typeof openAICompatibleProviders,
  body: Record<string, unknown>,
  options: {
    apiKeyOverride?: string;
    baseUrlOverride?: string;
    signal?: AbortSignal;
  } = {},
) {
  const provider = openAICompatibleProviders[providerId];

  if (providerId === "openrouter" && !options.apiKeyOverride) {
    return Promise.resolve(
      openAIError(
        "An OpenRouter BYOK credential is required for this model.",
        400,
        "openrouter_byok_required",
        "invalid_request_error",
        "model",
      ),
    );
  }

  // OpenAI-compatible providers share one adapter shape, but each has its own
  // key/base-url environment contract. Keeping the registry here prevents the
  // gateway route loop from knowing provider-specific operational details.
  return createOpenAICompatibleChatCompletion({
    apiKeyEnv: provider.apiKeyEnv,
    apiKeyOverride: options.apiKeyOverride,
    baseUrl:
      options.baseUrlOverride ??
      process.env[provider.baseUrlEnv] ??
      provider.defaultBaseUrl,
    body,
    providerName: provider.providerName,
    signal: options.signal,
  });
}
