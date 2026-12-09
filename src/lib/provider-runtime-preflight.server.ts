import {
  gatewayModels,
  type ProviderId,
  type UpstreamProviderId,
} from "#/lib/ai/models";
import { resolveSub2ApiProvider } from "#/lib/sub2api-config";

export type ProviderRuntimePreflightStatus =
  | "checking_skipped"
  | "controlled_test_fixture"
  | "model_not_listed"
  | "provider_not_configured"
  | "ready"
  | "upstream_auth_failed"
  | "upstream_rate_limited"
  | "upstream_unhealthy"
  | "upstream_unreachable";

type ProviderRuntimePreflightItem = {
  base_url_origin: string | null;
  blocker_code: string | null;
  configured: boolean;
  latency_ms: number | null;
  message: string;
  model: string | null;
  provider: ProviderId;
  recovery_actions: Array<{
    href: string;
    label: string;
  }>;
  reachable: boolean;
  status: ProviderRuntimePreflightStatus;
  status_code: number | null;
};

type ProviderRuntimePreflightResponse = {
  generated_at: string;
  model: string;
  next_best_action: {
    href: string;
    label: string;
    reason: string;
  };
  object: "provider_runtime_preflight";
  provider: ProviderId;
  providers: Array<ProviderRuntimePreflightItem>;
  summary: {
    blocked_count: number;
    provider_not_configured_count: number;
    ready_count: number;
    upstream_unreachable_count: number;
  };
};

const providerEnvironment: Record<
  UpstreamProviderId,
  {
    baseUrlEnv: string;
    defaultBaseUrl: string;
    keyEnv: string;
    modelsPath: string;
    platformKeySupported?: boolean;
  }
> = {
  anthropic: {
    baseUrlEnv: "ANTHROPIC_BASE_URL",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    keyEnv: "ANTHROPIC_API_KEY",
    modelsPath: "/models",
  },
  baidu: {
    baseUrlEnv: "QIANFAN_BASE_URL",
    defaultBaseUrl: "https://qianfan.baidubce.com/v2",
    keyEnv: "QIANFAN_API_KEY",
    modelsPath: "/models",
  },
  "bytedance-seed": {
    baseUrlEnv: "ARK_BASE_URL",
    defaultBaseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    keyEnv: "ARK_API_KEY",
    modelsPath: "/models",
  },
  deepseek: {
    baseUrlEnv: "DEEPSEEK_BASE_URL",
    defaultBaseUrl: "https://api.deepseek.com",
    keyEnv: "DEEPSEEK_API_KEY",
    modelsPath: "/models",
  },
  gemini: {
    baseUrlEnv: "GEMINI_BASE_URL",
    // Match the OpenAI-compatible chat adapter so preflight validates the
    // exact base URL and Bearer credential contract used by real requests.
    defaultBaseUrl:
      "https://generativelanguage.googleapis.com/v1beta/openai",
    keyEnv: "GEMINI_API_KEY",
    modelsPath: "/models",
  },
  groq: {
    baseUrlEnv: "GROQ_BASE_URL",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    keyEnv: "GROQ_API_KEY",
    modelsPath: "/models",
  },
  mistral: {
    baseUrlEnv: "MISTRAL_BASE_URL",
    defaultBaseUrl: "https://api.mistral.ai/v1",
    keyEnv: "MISTRAL_API_KEY",
    modelsPath: "/models",
  },
  moonshotai: {
    baseUrlEnv: "MOONSHOT_BASE_URL",
    defaultBaseUrl: "https://api.moonshot.ai/v1",
    keyEnv: "MOONSHOT_API_KEY",
    modelsPath: "/models",
  },
  openai: {
    baseUrlEnv: "OPENAI_BASE_URL",
    defaultBaseUrl: "https://api.openai.com/v1",
    keyEnv: "OPENAI_API_KEY",
    modelsPath: "/models",
  },
  openrouter: {
    baseUrlEnv: "OPENROUTER_BASE_URL",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    keyEnv: "OPENROUTER_API_KEY",
    modelsPath: "/models/user",
    platformKeySupported: false,
  },
  qwen: {
    baseUrlEnv: "DASHSCOPE_BASE_URL",
    defaultBaseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    keyEnv: "DASHSCOPE_API_KEY",
    modelsPath: "/models",
  },
  tencent: {
    baseUrlEnv: "HUNYUAN_BASE_URL",
    defaultBaseUrl: "https://tokenhub-intl.tencentmaas.com/v1",
    keyEnv: "HUNYUAN_API_KEY",
    modelsPath: "/models",
  },
  together: {
    baseUrlEnv: "TOGETHER_BASE_URL",
    defaultBaseUrl: "https://api.together.xyz/v1",
    keyEnv: "TOGETHER_API_KEY",
    modelsPath: "/models",
  },
  "z-ai": {
    baseUrlEnv: "ZAI_BASE_URL",
    defaultBaseUrl: "https://api.z.ai/api/paas/v4",
    keyEnv: "ZAI_API_KEY",
    modelsPath: "/models",
  },
  xai: {
    baseUrlEnv: "XAI_BASE_URL",
    defaultBaseUrl: "https://api.x.ai/v1",
    keyEnv: "XAI_API_KEY",
    modelsPath: "/models",
  },
};

export async function createProviderRuntimePreflight(input: {
  configuredByokProviders?: Array<string>;
  modelId?: string | null;
  provider?: string | null;
  timeoutMs?: number;
}): Promise<ProviderRuntimePreflightResponse> {
  const requestedModelId = input.modelId?.trim() || null;
  const model =
    gatewayModels.find((model) => model.id === requestedModelId) ??
    gatewayModels[0];
  const provider =
    normalizeProvider(input.provider) ??
    resolvePreflightProvider(model.provider, model.fallbacks?.[0]?.provider);
  const effectiveModelId =
    provider === "openrouter" && requestedModelId ? requestedModelId : model.id;
  const item = await checkProviderRuntime({
    byokConfigured: input.configuredByokProviders?.includes(provider) ?? false,
    // Runtime-catalog models are intentionally absent from the static registry.
    // Preserve their exact OpenRouter ID so recovery actions do not silently
    // redirect the user to the first static model.
    modelId: effectiveModelId,
    provider,
    timeoutMs: input.timeoutMs ?? 5_000,
  });
  const readyCount =
    item.status === "ready" || item.status === "checking_skipped" ? 1 : 0;
  const providerNotConfiguredCount =
    item.status === "provider_not_configured" ? 1 : 0;
  const upstreamUnreachableCount =
    item.status === "upstream_unreachable" ? 1 : 0;
  const blockedCount = readyCount ? 0 : 1;

  return {
    generated_at: new Date().toISOString(),
    model: effectiveModelId,
    next_best_action: nextBestAction(item),
    object: "provider_runtime_preflight",
    provider,
    providers: [item],
    summary: {
      blocked_count: blockedCount,
      provider_not_configured_count: providerNotConfiguredCount,
      ready_count: readyCount,
      upstream_unreachable_count: upstreamUnreachableCount,
    },
  };
}

function normalizeProvider(
  provider?: string | null,
): UpstreamProviderId | null {
  if (!provider) {
    return null;
  }

  return provider in providerEnvironment
    ? (provider as UpstreamProviderId)
    : null;
}

function resolvePreflightProvider(
  provider: ProviderId,
  fallbackProvider?: ProviderId,
): UpstreamProviderId {
  if (provider in providerEnvironment) {
    return provider as UpstreamProviderId;
  }
  if (fallbackProvider && fallbackProvider in providerEnvironment) {
    return fallbackProvider as UpstreamProviderId;
  }
  return "openai";
}

async function checkProviderRuntime(input: {
  byokConfigured: boolean;
  modelId: string;
  provider: UpstreamProviderId;
  timeoutMs: number;
}): Promise<ProviderRuntimePreflightItem> {
  const config = providerEnvironment[input.provider];
  const core = resolveSub2ApiProvider(input.provider);
  const apiKey =
    core.enabled
      ? core.configured ? core.apiKey : undefined
      : config.platformKeySupported === false
      ? undefined
      : process.env[config.keyEnv]?.trim();
  const baseUrl =
    core.enabled
      ? core.baseUrl ?? ""
      : process.env[config.baseUrlEnv]?.trim() || config.defaultBaseUrl;
  const baseUrlOrigin = safeOrigin(baseUrl);

  if (!apiKey || apiKey.includes("replace-me") || apiKey === "xxx") {
    if (input.byokConfigured) {
      return createPreflightItem({
        baseUrlOrigin,
        blockerCode: null,
        configured: true,
        latencyMs: null,
        message: `${input.provider} has an active user BYOK credential; reachability will be validated by the request path.`,
        modelId: input.modelId,
        provider: input.provider,
        reachable: false,
        status: "checking_skipped",
        statusCode: null,
      });
    }

    return createPreflightItem({
      baseUrlOrigin,
      blockerCode: "provider_not_configured",
      configured: false,
      latencyMs: null,
      message:
        core.enabled
          ? "The selected sub2api core connection is not configured correctly."
          : config.platformKeySupported === false
          ? `${input.provider} currently requires an active user BYOK credential.`
          : `${config.keyEnv} is missing or placeholder-only.`,
      modelId: input.modelId,
      provider: input.provider,
      reachable: false,
      status: "provider_not_configured",
      statusCode: null,
    });
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.timeoutMs);
  let proxyDispatcher: import("undici").ProxyAgent | undefined;

  try {
    const modelsUrl = joinUrl(baseUrl, config.modelsPath);
    const requestInit = {
      headers: {
        authorization: `Bearer ${apiKey}`,
      },
      method: "GET",
      ...(core.enabled ? { redirect: "error" as const } : {}),
      signal: controller.signal,
    };
    // Match the OpenAI-compatible dispatch adapter: Node's global fetch does
    // not honor HTTP(S)_PROXY, so a direct preflight can falsely say unreachable.
    const proxy = process.env.HTTPS_PROXY ?? process.env.HTTP_PROXY;
    const hostname = new URL(modelsUrl).hostname;
    const useProxy = proxy && hostname !== "localhost" &&
      !/^(?:127(?:\.\d{1,3}){3}|\[::1\])$/.test(hostname);
    const response = useProxy
      ? await (async () => {
          const { fetch: undiciFetch, ProxyAgent } = await import("undici");
          proxyDispatcher = new ProxyAgent(proxy);
          return await undiciFetch(modelsUrl, { ...requestInit, dispatcher: proxyDispatcher }) as unknown as Response;
        })()
      : await fetch(modelsUrl, requestInit);
    const latencyMs = Date.now() - startedAt;
    const upstreamError = response.ok || core.enabled
      ? null
      : await readUpstreamErrorMessage(response);

    if (response.ok) {
      // The controlled smoke provider intentionally responds to any prompt.
      // A successful catalog request from it is not evidence of real inference.
      if (response.headers.get("x-wheelrouter-test-fixture") === "controlled-openai-compatible") {
        return createPreflightItem({
          baseUrlOrigin,
          blockerCode: "controlled_test_fixture",
          configured: true,
          latencyMs,
          message: "This instance uses the controlled test provider. Replies are simulated, not generated by the selected model.",
          modelId: input.modelId,
          provider: input.provider,
          reachable: true,
          status: "controlled_test_fixture",
          statusCode: response.status,
        });
      }
      // Only assert model absence when a nonempty OpenAI catalog supplies
      // exact IDs. Other providers may omit models or use a different shape.
      if (!core.enabled && input.provider === "openai") {
        const selectedModel = gatewayModels.find((model) => model.id === input.modelId);
        if (selectedModel?.provider === "openai") {
          const catalog = await response.json().catch(() => null) as {
            data?: Array<{ id?: unknown }>;
          } | null;
          const listed = catalog && Array.isArray(catalog.data)
            ? catalog.data.filter((entry) => entry && typeof entry.id === "string")
            : [];
          if (listed.length && !listed.some((entry) => entry.id === selectedModel.upstreamModel)) {
            return createPreflightItem({
              baseUrlOrigin,
              blockerCode: "model_not_listed",
              configured: true,
              latencyMs,
              message: "The configured OpenAI account's model list does not include the selected model. Choose an available model or verify model access.",
              modelId: input.modelId,
              provider: input.provider,
              reachable: true,
              status: "model_not_listed",
              statusCode: response.status,
            });
          }
        }
      }
      return createPreflightItem({
        baseUrlOrigin,
        blockerCode: null,
        configured: true,
        latencyMs,
        message: `${input.provider} provider credential and model-list endpoint responded successfully${core.enabled ? " via sub2api" : ""}.`,
        modelId: input.modelId,
        provider: input.provider,
        reachable: true,
        status: "ready",
        statusCode: response.status,
      });
    }

    if (response.status === 401 || response.status === 403) {
      return createPreflightItem({
        baseUrlOrigin,
        blockerCode: "upstream_auth_failed",
        configured: true,
        latencyMs,
        message: appendUpstreamError(
          `${core.enabled ? "The sub2api group credential" : config.keyEnv} was present, but the upstream provider rejected it.`,
          upstreamError,
        ),
        modelId: input.modelId,
        provider: input.provider,
        reachable: true,
        status: "upstream_auth_failed",
        statusCode: response.status,
      });
    }

    if (response.status === 429) {
      return createPreflightItem({
        baseUrlOrigin,
        blockerCode: "upstream_rate_limited",
        configured: true,
        latencyMs,
        message: appendUpstreamError(
          `${input.provider} provider returned a rate-limit response during preflight.`,
          upstreamError,
        ),
        modelId: input.modelId,
        provider: input.provider,
        reachable: true,
        status: "upstream_rate_limited",
        statusCode: response.status,
      });
    }

    return createPreflightItem({
      baseUrlOrigin,
      blockerCode: "upstream_unhealthy",
      configured: true,
      latencyMs,
      message: appendUpstreamError(
        `${input.provider} provider returned HTTP ${response.status} during preflight.`,
        upstreamError,
      ),
      modelId: input.modelId,
      provider: input.provider,
      reachable: false,
      status: "upstream_unhealthy",
      statusCode: response.status,
    });
  } catch (error) {
    return createPreflightItem({
      baseUrlOrigin,
      blockerCode: "upstream_unreachable",
      configured: true,
      latencyMs: Date.now() - startedAt,
      message:
        error instanceof Error
          ? error.message
          : `${input.provider} provider was unreachable during preflight.`,
      modelId: input.modelId,
      provider: input.provider,
      reachable: false,
      status: "upstream_unreachable",
      statusCode: null,
    });
  } finally {
    clearTimeout(timeout);
    proxyDispatcher?.destroy();
  }
}

function createPreflightItem(input: {
  baseUrlOrigin: string | null;
  blockerCode: string | null;
  configured: boolean;
  latencyMs: number | null;
  message: string;
  modelId: string;
  provider: ProviderId;
  reachable: boolean;
  status: ProviderRuntimePreflightStatus;
  statusCode: number | null;
}): ProviderRuntimePreflightItem {
  return {
    base_url_origin: input.baseUrlOrigin,
    blocker_code: input.blockerCode,
    configured: input.configured,
    latency_ms: input.latencyMs,
    message: input.message,
    model: input.modelId,
    provider: input.provider,
    reachable: input.reachable,
    recovery_actions: providerRecoveryActions(input.status, input.modelId),
    status: input.status,
    status_code: input.statusCode,
  };
}

function providerRecoveryActions(
  status: ProviderRuntimePreflightStatus,
  modelId: string,
) {
  if (status === "ready" || status === "checking_skipped") {
    return [
      {
        href: `/playground?model=${encodeURIComponent(modelId)}`,
        label: "Run request",
      },
    ];
  }

  if (
    status === "provider_not_configured" ||
    status === "upstream_auth_failed"
  ) {
    return [
      {
        href: "/api-reference",
        label: "Review provider env",
      },
      {
        href: "/status",
        label: "Check status",
      },
    ];
  }

  return [
    {
      href: "/status",
      label: "Check provider status",
    },
    {
      href: "/support",
      label: "Open support",
    },
  ];
}

function nextBestAction(item: ProviderRuntimePreflightItem) {
  if (item.status === "ready" || item.status === "checking_skipped") {
    return {
      href: `/chat?model=${encodeURIComponent(item.model ?? "")}`,
      label: "Send the chat request",
      reason: "provider_runtime_ready",
    };
  }

  if (item.status === "provider_not_configured") {
    return {
      href: "/api-reference",
      label: "Configure provider runtime",
      reason: "provider_not_configured",
    };
  }

  if (item.status === "upstream_unreachable") {
    return {
      href: "/status",
      label: "Check upstream connectivity",
      reason: "upstream_unreachable",
    };
  }

  return {
    href: item.recovery_actions[0]?.href ?? "/support",
    label: item.recovery_actions[0]?.label ?? "Review provider runtime",
    reason: item.blocker_code ?? item.status,
  };
}

function safeOrigin(baseUrl: string) {
  try {
    return new URL(baseUrl).origin;
  } catch {
    return null;
  }
}

function joinUrl(baseUrl: string, path: string) {
  return `${baseUrl.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
}

async function readUpstreamErrorMessage(response: Response) {
  const contentType = response.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("application/json")) {
      return findUpstreamErrorMessage(await response.json());
    }

    return normalizeUpstreamErrorText(await response.text());
  } catch {
    return null;
  }
}

function findUpstreamErrorMessage(value: unknown): string | null {
  if (typeof value === "string") {
    return normalizeUpstreamErrorText(value);
  }
  if (!value || typeof value !== "object") {
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const message = findUpstreamErrorMessage(item);
      if (message) {
        return message;
      }
    }
    return null;
  }

  const record = value as Record<string, unknown>;
  for (const key of ["message", "detail", "error_description"]) {
    const message = findUpstreamErrorMessage(record[key]);
    if (message) {
      return message;
    }
  }
  return findUpstreamErrorMessage(record.error);
}

function normalizeUpstreamErrorText(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized || normalized.startsWith("<")) {
    return null;
  }
  return normalized.slice(0, 300);
}

function appendUpstreamError(message: string, upstreamError: string | null) {
  return upstreamError ? `${message} ${upstreamError}` : message;
}
