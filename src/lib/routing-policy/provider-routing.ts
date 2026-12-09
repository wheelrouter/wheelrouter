import {
  gatewayModels,
  getModelMaxInputPricePerMillionUsd,
  getModelMaxOutputPricePerMillionUsd,
  type GatewayModel,
  type ModelRoute,
  type ModelSupportedParameter,
  type ProviderId,
} from "#/lib/ai/models";
import type { GatewayProviderOperationalSignals } from "#/lib/ai/model-endpoints";
import {
  readRequiredProviderCapabilities,
  supportsRequiredProviderCapabilities,
} from "#/lib/ai/provider-capability-policy";
import { gatewayProviders } from "#/lib/ai/providers.ts";

const providerAliases: Record<string, ProviderId> = {
  anthropic: "anthropic",
  claude: "anthropic",
  baidu: "baidu",
  "baidu-qianfan": "baidu",
  ernie: "baidu",
  "bytedance-seed": "bytedance-seed",
  byteplus: "bytedance-seed",
  bytedance: "bytedance-seed",
  doubao: "bytedance-seed",
  seed: "bytedance-seed",
  deepseek: "deepseek",
  gemini: "gemini",
  google: "gemini",
  "google-gemini": "gemini",
  "google-ai": "gemini",
  "google-ai-studio": "gemini",
  "google-vertex": "gemini",
  vertex: "gemini",
  "vertex-ai": "gemini",
  groq: "groq",
  mistral: "mistral",
  "mistral-ai": "mistral",
  kimi: "moonshotai",
  moonshot: "moonshotai",
  "moonshot-ai": "moonshotai",
  moonshotai: "moonshotai",
  openai: "openai",
  "open-router": "openrouter",
  openrouter: "openrouter",
  qwen: "qwen",
  alibaba: "qwen",
  "alibaba-cloud": "qwen",
  "alibaba-qwen": "qwen",
  tencent: "tencent",
  "tencent-hunyuan": "tencent",
  hunyuan: "tencent",
  yuanbao: "tencent",
  together: "together",
  "together-ai": "together",
  "z-ai": "z-ai",
  "z-ai-zhipu": "z-ai",
  zai: "z-ai",
  zhipu: "z-ai",
  glm: "z-ai",
  "x-ai": "xai",
  xai: "xai",
};

export type ProviderRoutingOptions = {
  allowFallbacks: boolean;
  dataCollection: "allow" | "deny";
  enforceDistillableText: boolean;
  ignore: Array<ProviderId>;
  maxPrice: {
    inputPerMillionUsd: number | null;
    outputPerMillionUsd: number | null;
    requestUsd: number | null;
    imageUsd: number | null;
    audioUsd: number | null;
  } | null;
  only: Array<ProviderId>;
  order: Array<ProviderId>;
  preferredMaxLatencyMs: number | null;
  preferredMinThroughput: number | null;
  quantizations: Array<string>;
  requireParameters: boolean;
  sort: "exacto" | "latency" | "price" | "throughput" | null;
  sortPartition: "model" | "none" | null;
  zdr: boolean;
};

export type ProviderRouteDiagnostic = ModelRoute & {
  eligible: boolean;
  reasons: Array<string>;
};

export type ProviderRoutePricingSnapshot = {
  audio_usd: null;
  exceeded: Array<{
    actual: number | null;
    dimension:
      | "audio"
      | "completion"
      | "image"
      | "pricing"
      | "prompt"
      | "request";
    max: number | null;
  }>;
  image_usd: null;
  input_per_million_usd: number | null;
  max_price_exceeded: boolean;
  output_per_million_usd: number | null;
  pricing_available: boolean;
  request_usd: null;
};

export type ProviderRouteSignalSnapshot = {
  latency_ms: number | null;
  source: "live" | "none";
  throughput_tokens_per_second: number | null;
  uptime_last_30m: number | null;
};

export type ProviderRouteSimulationSnapshot = {
  pricing: ProviderRoutePricingSnapshot;
  routing_signals: ProviderRouteSignalSnapshot;
};

export function resolveProviderRoutes(input: {
  body: Record<string, unknown>;
  configuredFallbacks: Array<ModelRoute> | null;
  model: GatewayModel;
  operationalSignals?: GatewayProviderOperationalSignals;
}) {
  const routeState = readProviderRouteState(input);
  const providerOptions = routeState.providerOptions;
  const routes = routeState.candidates
    .filter((candidate) => candidate.reasons.length === 0)
    .map((candidate) => ({
      provider: candidate.provider,
      upstreamModel: candidate.upstreamModel,
    }));

  const uniqueRoutes = dedupeRoutes(routes);

  if (providerOptions.order.length > 0) {
    // OpenRouter treats `order` as a custom provider subset, not merely as a
    // priority boost. Filtering above removes providers outside the caller's
    // ordered list; this sort preserves the explicit attempt order for the
    // remaining compatible routes.
    const orderedRoutes = uniqueRoutes.sort((left, right) => {
      const leftIndex = providerOptions.order.indexOf(left.provider);
      const rightIndex = providerOptions.order.indexOf(right.provider);

      return readSortIndex(leftIndex) - readSortIndex(rightIndex);
    });

    // `allow_fallbacks=false` means use only the primary/custom provider and
    // surface its upstream error if it fails. For custom provider order, the
    // first compatible ordered route is that primary route.
    return routeState.allowFallbacks
      ? orderedRoutes
      : orderedRoutes.slice(0, 1);
  }

  if (providerOptions.sort === "price") {
    return sortRoutesWithPartition(
      uniqueRoutes,
      providerOptions,
      input.operationalSignals,
      (left, right) =>
        compareRouteOperationalPreference(
          left,
          right,
          providerOptions,
          input.operationalSignals,
        ) || getRoutePriceScore(left) - getRoutePriceScore(right),
    );
  }

  if (providerOptions.sort === "latency") {
    return sortRoutesWithPartition(
      uniqueRoutes,
      providerOptions,
      input.operationalSignals,
      (left, right) =>
        compareRouteOperationalPreference(
          left,
          right,
          providerOptions,
          input.operationalSignals,
        ) ||
        getRouteLatencyScore(left, input.operationalSignals) -
          getRouteLatencyScore(right, input.operationalSignals),
    );
  }

  if (providerOptions.sort === "throughput") {
    return sortRoutesWithPartition(
      uniqueRoutes,
      providerOptions,
      input.operationalSignals,
      (left, right) =>
        compareRouteOperationalPreference(
          left,
          right,
          providerOptions,
          input.operationalSignals,
        ) ||
        getRouteThroughputScore(right, input.operationalSignals) -
          getRouteThroughputScore(left, input.operationalSignals),
    );
  }

  if (providerOptions.sort === "exacto") {
    return sortRoutesByExacto(
      uniqueRoutes,
      providerOptions,
      input.operationalSignals,
    );
  }

  return sortRoutesByOperationalPreference(
    uniqueRoutes,
    providerOptions,
    input.operationalSignals,
  );
}

export function explainProviderRouteCandidates(input: {
  body: Record<string, unknown>;
  configuredFallbacks: Array<ModelRoute> | null;
  model: GatewayModel;
  operationalSignals?: GatewayProviderOperationalSignals;
}): Array<ProviderRouteDiagnostic> {
  return dedupeRouteDiagnostics(readProviderRouteState(input).candidates);
}

export function describeProviderRouteForSimulation(
  route: ModelRoute,
  input: {
    body: Record<string, unknown>;
    operationalSignals?: GatewayProviderOperationalSignals;
  },
): ProviderRouteSimulationSnapshot {
  const providerOptions = readProviderOptions(input.body.provider);

  return {
    pricing: readProviderRoutePricingSnapshot(route, providerOptions.maxPrice),
    routing_signals: readProviderRouteSignalSnapshot(
      route,
      input.operationalSignals,
    ),
  };
}

function readProviderRouteState(input: {
  body: Record<string, unknown>;
  configuredFallbacks: Array<ModelRoute> | null;
  model: GatewayModel;
  operationalSignals?: GatewayProviderOperationalSignals;
}) {
  const providerOptions = readProviderOptions(input.body.provider);
  const allowFallbacks =
    providerOptions.allowFallbacks !== false && input.body.stream !== true;
  const primaryRoute = {
    provider: input.model.provider,
    upstreamModel: input.model.upstreamModel,
  };
  const candidateFallbacks =
    input.configuredFallbacks ?? input.model.fallbacks ?? [];
  const fallbackRoutes =
    allowFallbacks || providerOptions.order.length > 0
      ? candidateFallbacks
      : [];
  const requiredCapabilities = readRequiredProviderCapabilities(input.body, {
    requireParameters: providerOptions.requireParameters,
  });
  const requiredParameters = readRequiredModelParameters(input.body, {
    requireParameters: providerOptions.requireParameters,
  });

  const candidates = [primaryRoute, ...fallbackRoutes].map((route) => ({
    ...route,
    eligible: false,
    reasons: readProviderRouteRejectionReasons(route, {
      body: input.body,
      operationalSignals: input.operationalSignals,
      providerOptions,
      requiredCapabilities,
      requiredParameters,
    }),
  }));

  return {
    allowFallbacks,
    candidates: candidates.map((candidate) => ({
      ...candidate,
      eligible: candidate.reasons.length === 0,
    })),
    providerOptions,
  };
}

function readProviderRouteRejectionReasons(
  route: ModelRoute,
  input: {
    body: Record<string, unknown>;
    operationalSignals?: GatewayProviderOperationalSignals;
    providerOptions: ProviderRoutingOptions;
    requiredCapabilities: ReturnType<typeof readRequiredProviderCapabilities>;
    requiredParameters: Array<ModelSupportedParameter>;
  },
) {
  const reasons: Array<string> = [];
  const providerOptions = input.providerOptions;

  if (
    providerOptions.only.length > 0 &&
    !providerOptions.only.includes(route.provider)
  ) {
    reasons.push("provider_not_in_only");
  }

  if (providerOptions.ignore.includes(route.provider)) {
    reasons.push("provider_ignored");
  }

  if (
    providerOptions.order.length > 0 &&
    !providerOptions.order.includes(route.provider)
  ) {
    reasons.push("provider_not_in_order");
  }

  if (!isWithinOperationalAvailability(route, input.operationalSignals)) {
    reasons.push("provider_unavailable");
  }

  if (!isWithinDataPolicy(route, providerOptions)) {
    reasons.push("data_policy_mismatch");
  }

  if (!isWithinDistillableTextPolicy(route, providerOptions)) {
    reasons.push("distillable_text_required");
  }

  if (!isWithinPromptCachingPolicy(route, input.body)) {
    reasons.push("prompt_cache_control_unsupported");
  }

  if (!isWithinQuantizations(route, providerOptions.quantizations)) {
    reasons.push("quantization_mismatch");
  }

  if (!isWithinMaxPrice(route, providerOptions.maxPrice)) {
    reasons.push("max_price_exceeded");
  }

  if (
    !supportsRequiredProviderCapabilities(route, input.requiredCapabilities)
  ) {
    reasons.push("provider_capability_missing");
  }

  if (!supportsRequiredModelParameters(route, input.requiredParameters)) {
    reasons.push("model_parameter_unsupported");
  }

  return reasons;
}

function dedupeRouteDiagnostics(routes: Array<ProviderRouteDiagnostic>) {
  const seen = new Set<string>();

  return routes.filter((route) => {
    const key = `${route.provider}:${route.upstreamModel}`;

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

export function readConfiguredFallbacks(modelId: string) {
  const raw = process.env.AI_GATEWAY_FALLBACKS_JSON;

  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as Record<string, Array<ModelRoute>>;
    const routes = parsed[modelId];

    if (!Array.isArray(routes)) {
      return null;
    }

    const validRoutes = routes.filter(
      (route) =>
        route &&
        isProviderId(route.provider) &&
        typeof route.upstreamModel === "string" &&
        route.upstreamModel.length > 0,
    );

    return validRoutes.length > 0 ? validRoutes : null;
  } catch {
    return null;
  }
}

export function readProviderOptions(input: unknown): ProviderRoutingOptions {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {
      allowFallbacks: true,
      dataCollection: "allow",
      enforceDistillableText: false,
      ignore: [],
      maxPrice: null,
      only: [],
      order: [],
      preferredMaxLatencyMs: null,
      preferredMinThroughput: null,
      quantizations: [],
      requireParameters: false,
      sort: null,
      sortPartition: null,
      zdr: false,
    };
  }

  const record = input as Record<string, unknown>;

  return {
    allowFallbacks:
      record.allow_fallbacks !== false && record.allowFallbacks !== false,
    dataCollection: readDataCollection(
      record.data_collection ?? record.dataCollection,
    ),
    enforceDistillableText:
      record.enforce_distillable_text === true ||
      record.enforceDistillableText === true,
    ignore: readProviderList(record.ignore),
    maxPrice: readMaxPrice(record.max_price),
    only: readProviderList(record.only),
    order: readProviderList(record.order),
    preferredMaxLatencyMs:
      readPositiveNumber(
        record.preferred_max_latency_ms ?? record.preferredMaxLatencyMs,
      ) ??
      readLatencySecondsAsMs(
        record.preferred_max_latency ?? record.preferredMaxLatency,
      ),
    preferredMinThroughput: readPositiveNumberOrPercentile(
      record.preferred_min_throughput ?? record.preferredMinThroughput,
    ),
    quantizations: readQuantizations(record.quantizations),
    requireParameters:
      record.require_parameters === true || record.requireParameters === true,
    sort: readSort(record.sort),
    sortPartition: readSortPartition(record.sort),
    zdr: record.zdr === true,
  };
}

function readSort(input: unknown) {
  if (
    input === "price" ||
    input === "latency" ||
    input === "throughput" ||
    input === "exacto"
  ) {
    return input;
  }

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return null;
  }

  const by = (input as Record<string, unknown>).by;

  return by === "price" ||
    by === "latency" ||
    by === "throughput" ||
    by === "exacto"
    ? by
    : null;
}

function readSortPartition(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return null;
  }

  const partition = (input as Record<string, unknown>).partition;

  // OpenRouter's object sort config defaults to `model`: endpoint sorting
  // should not promote a fallback model ahead of the user's primary model
  // unless the caller explicitly chooses `partition: "none"`.
  return partition === "none" ? "none" : "model";
}

function readMaxPrice(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return null;
  }

  const record = input as Record<string, unknown>;
  const inputPerMillionUsd = readPositiveNumber(
    record.prompt ?? record.input_per_million_usd,
  );
  const outputPerMillionUsd = readPositiveNumber(
    record.completion ?? record.output_per_million_usd,
  );
  const requestUsd = readPositiveNumber(record.request);
  const imageUsd = readPositiveNumber(record.image);
  const audioUsd = readPositiveNumber(record.audio);

  return inputPerMillionUsd === null &&
    outputPerMillionUsd === null &&
    requestUsd === null &&
    imageUsd === null &&
    audioUsd === null
    ? null
    : {
        inputPerMillionUsd,
        outputPerMillionUsd,
        requestUsd,
        imageUsd,
        audioUsd,
      };
}

function readPositiveNumberOrPercentile(input: unknown) {
  const direct = readPositiveNumber(input);

  if (direct !== null) {
    return direct;
  }

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return null;
  }

  const values = ["p99", "p90", "p75", "p50"].flatMap((key) => {
    const value = (input as Record<string, unknown>)[key];
    return typeof value === "number" && Number.isFinite(value) && value >= 0
      ? [value]
      : [];
  });

  if (values.length === 0) {
    return null;
  }

  // Runtime routing currently stores one latency/throughput value per provider,
  // not full percentiles. Use the most conservative supplied cutoff so
  // OpenRouter-style percentile objects still influence ordering without
  // pretending we have richer telemetry than the gateway has measured.
  return Math.max(...values);
}

function readProviderList(input: unknown) {
  if (!Array.isArray(input)) {
    return [];
  }

  return input.flatMap((value) => {
    const providerId = normalizeProviderId(value);

    return providerId ? [providerId] : [];
  });
}

function readDataCollection(input: unknown) {
  return input === "deny" ? "deny" : "allow";
}

function readQuantizations(input: unknown) {
  if (!Array.isArray(input)) {
    return [];
  }

  return input.filter(
    (value) =>
      value === "int4" ||
      value === "int8" ||
      value === "fp4" ||
      value === "fp6" ||
      value === "fp8" ||
      value === "fp16" ||
      value === "bf16" ||
      value === "fp32" ||
      value === "unknown",
  );
}

function isProviderId(input: unknown): input is ProviderId {
  return (
    input === "anthropic" ||
    input === "baidu" ||
    input === "bytedance-seed" ||
    input === "deepseek" ||
    input === "gemini" ||
    input === "groq" ||
    input === "mistral" ||
    input === "moonshotai" ||
    input === "openai" ||
    input === "openrouter" ||
    input === "qwen" ||
    input === "tencent" ||
    input === "together" ||
    input === "z-ai" ||
    input === "xai"
  );
}

function normalizeProviderId(input: unknown): ProviderId | null {
  if (isProviderId(input)) {
    return input;
  }

  if (typeof input !== "string") {
    return null;
  }

  // Public clients commonly send provider display names rather than internal
  // slugs. Normalize those aliases at the gateway boundary so routing policy
  // remains typed and adapters never need to understand UI labels.
  const normalized = input
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return providerAliases[normalized] ?? null;
}

function readSortIndex(index: number) {
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
}

function isWithinMaxPrice(
  route: ModelRoute,
  maxPrice: {
    inputPerMillionUsd: number | null;
    outputPerMillionUsd: number | null;
    requestUsd: number | null;
    imageUsd: number | null;
    audioUsd: number | null;
  } | null,
) {
  if (!maxPrice) {
    return true;
  }

  const pricing = findRoutePricing(route);

  if (!pricing) {
    return false;
  }

  if (
    maxPrice.inputPerMillionUsd !== null &&
    pricing.inputPerMillionUsd > maxPrice.inputPerMillionUsd
  ) {
    return false;
  }

  if (
    maxPrice.outputPerMillionUsd !== null &&
    pricing.outputPerMillionUsd > maxPrice.outputPerMillionUsd
  ) {
    return false;
  }

  // OpenRouter's public endpoint pricing also exposes request/image/audio
  // dimensions. This gateway currently routes text token calls only, so those
  // caps are parsed and carried in policy state for future multimodal routers
  // but are not applied to token-only route pricing.
  return true;
}

function readProviderRoutePricingSnapshot(
  route: ModelRoute,
  maxPrice: ProviderRoutingOptions["maxPrice"],
): ProviderRoutePricingSnapshot {
  const pricing = findRoutePricing(route);
  const exceeded: ProviderRoutePricingSnapshot["exceeded"] = [];

  if (!pricing) {
    if (maxPrice) {
      exceeded.push({ actual: null, dimension: "pricing", max: null });
    }

    return {
      audio_usd: null,
      exceeded,
      image_usd: null,
      input_per_million_usd: null,
      max_price_exceeded: exceeded.length > 0,
      output_per_million_usd: null,
      pricing_available: false,
      request_usd: null,
    };
  }

  if (
    maxPrice?.inputPerMillionUsd !== null &&
    typeof maxPrice?.inputPerMillionUsd === "number" &&
    pricing.inputPerMillionUsd > maxPrice.inputPerMillionUsd
  ) {
    exceeded.push({
      actual: pricing.inputPerMillionUsd,
      dimension: "prompt",
      max: maxPrice.inputPerMillionUsd,
    });
  }

  if (
    maxPrice?.outputPerMillionUsd !== null &&
    typeof maxPrice?.outputPerMillionUsd === "number" &&
    pricing.outputPerMillionUsd > maxPrice.outputPerMillionUsd
  ) {
    exceeded.push({
      actual: pricing.outputPerMillionUsd,
      dimension: "completion",
      max: maxPrice.outputPerMillionUsd,
    });
  }

  return {
    audio_usd: null,
    exceeded,
    image_usd: null,
    input_per_million_usd: pricing.inputPerMillionUsd,
    max_price_exceeded: exceeded.length > 0,
    output_per_million_usd: pricing.outputPerMillionUsd,
    pricing_available: true,
    request_usd: null,
  };
}

function isWithinDataPolicy(
  route: ModelRoute,
  options: {
    dataCollection: "allow" | "deny";
    zdr: boolean;
  },
) {
  if (options.dataCollection === "allow" && !options.zdr) {
    return true;
  }

  const provider = findProvider(route.provider);

  if (!provider) {
    return false;
  }

  // OpenRouter exposes per-request data-policy routing. Until this gateway has
  // enterprise ZDR provider channels configured, strict data-deny and ZDR
  // requests are routed only to providers explicitly marked zero-data-retention.
  return provider.features.zeroDataRetention;
}

function isWithinQuantizations(
  route: ModelRoute,
  quantizations: Array<string>,
) {
  if (quantizations.length === 0) {
    return true;
  }

  const model = findRouteModel(route);

  if (!model) {
    return false;
  }

  return quantizations.includes(model.capabilities.quantization ?? "unknown");
}

function readRequiredModelParameters(
  body: Record<string, unknown>,
  options: { requireParameters: boolean },
) {
  if (!options.requireParameters) {
    return [];
  }

  return supportedParameterNames.filter((parameter) =>
    hasRequestedParameter(body, parameter),
  );
}

function supportsRequiredModelParameters(
  route: ModelRoute,
  requiredParameters: Array<ModelSupportedParameter>,
) {
  if (requiredParameters.length === 0) {
    return true;
  }

  const model = findRouteModel(route);

  if (!model) {
    return false;
  }

  // OpenRouter's `require_parameters` is a preflight contract: the selected
  // route must explicitly support every requested parameter. Keep that check at
  // the route/model layer so provider adapters never receive incompatible
  // parameters just because another fallback happened to support them.
  return requiredParameters.every((parameter) =>
    model.supportedParameters.includes(parameter),
  );
}

const supportedParameterNames = [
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
] satisfies Array<ModelSupportedParameter>;

function hasRequestedParameter(
  body: Record<string, unknown>,
  parameter: ModelSupportedParameter,
) {
  // Treat null the same way OpenAI-compatible clients usually intend it: the
  // field is present only because a serializer emitted an explicit empty value.
  // `provider.require_parameters` should prove support for active controls, not
  // accidentally discard routes for omitted nullable controls.
  return typeof body[parameter] !== "undefined" && body[parameter] !== null;
}

function isWithinDistillableTextPolicy(
  route: ModelRoute,
  options: { enforceDistillableText: boolean },
) {
  if (!options.enforceDistillableText) {
    return true;
  }

  const provider = findProvider(route.provider);

  return provider?.features.distillableText === true;
}

function isWithinPromptCachingPolicy(
  route: ModelRoute,
  body: Record<string, unknown>,
) {
  if (!hasCacheControl(body.cache_control)) {
    return true;
  }

  // OpenRouter's top-level cache_control is a gateway routing hint, not an
  // OpenAI-compatible upstream parameter. OpenRouter currently documents this
  // control for Anthropic prompt caching specifically, so keep the route
  // selection narrow instead of treating every automatic-cache provider as an
  // explicit cache-control target.
  return route.provider === "anthropic";
}

function hasCacheControl(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return false;
  }

  return Object.keys(input).length > 0;
}

function isWithinOperationalAvailability(
  route: ModelRoute,
  operationalSignals: GatewayProviderOperationalSignals | undefined,
) {
  const liveSignal = operationalSignals?.[route.provider];

  // Absence of telemetry is unknown, not an outage. Once a provider has recent
  // samples, status becomes authoritative for route selection.
  return !liveSignal || liveSignal.status === 0;
}

function readOperationalPreferenceRank(
  route: ModelRoute,
  options: {
    preferredMaxLatencyMs: number | null;
    preferredMinThroughput: number | null;
  },
  operationalSignals: GatewayProviderOperationalSignals | undefined,
) {
  if (
    options.preferredMaxLatencyMs === null &&
    options.preferredMinThroughput === null
  ) {
    return 0;
  }

  const signals = readProviderRoutingSignal(route.provider, operationalSignals);

  if (!signals) {
    return 1;
  }

  // OpenRouter treats these as preferences, not requirements. Keep every
  // otherwise-eligible route available for fallback. Measured matches rank
  // first, unknown providers remain eligible, and measured misses rank last.
  if (
    options.preferredMaxLatencyMs !== null &&
    signals.latencyMs !== null &&
    signals.latencyMs > options.preferredMaxLatencyMs
  ) {
    return 2;
  }

  if (
    options.preferredMinThroughput !== null &&
    signals.throughputTokensPerSecond !== null &&
    signals.throughputTokensPerSecond < options.preferredMinThroughput
  ) {
    return 2;
  }

  if (
    (options.preferredMaxLatencyMs !== null && signals.latencyMs === null) ||
    (options.preferredMinThroughput !== null &&
      signals.throughputTokensPerSecond === null)
  ) {
    return 1;
  }

  return 0;
}

function sortRoutesByOperationalPreference(
  routes: Array<ModelRoute>,
  options: ProviderRoutingOptions,
  operationalSignals: GatewayProviderOperationalSignals | undefined,
) {
  return [...routes].sort((left, right) =>
    compareRouteOperationalPreference(left, right, options, operationalSignals),
  );
}

function compareRouteOperationalPreference(
  left: ModelRoute,
  right: ModelRoute,
  options: ProviderRoutingOptions,
  operationalSignals: GatewayProviderOperationalSignals | undefined,
) {
  const leftRank = readOperationalPreferenceRank(
    left,
    options,
    operationalSignals,
  );
  const rightRank = readOperationalPreferenceRank(
    right,
    options,
    operationalSignals,
  );

  return leftRank - rightRank;
}

function sortRoutesWithPartition(
  routes: Array<ModelRoute>,
  options: ProviderRoutingOptions,
  operationalSignals: GatewayProviderOperationalSignals | undefined,
  compare: (left: ModelRoute, right: ModelRoute) => number,
) {
  if (options.sortPartition !== "model") {
    return sortRoutesByOperationalPreference(
      routes,
      options,
      operationalSignals,
    ).sort(compare);
  }

  // OpenRouter's `partition: "model"` keeps model fallback order intact while
  // still allowing endpoints/providers for the same model to be sorted. Group
  // by upstream model in first-seen order so cheaper backup models do not jump
  // ahead of the requested model.
  return groupRoutesByUpstreamModel(routes).flatMap((group) =>
    sortRoutesByOperationalPreference(group, options, operationalSignals).sort(
      compare,
    ),
  );
}

function sortRoutesByExacto(
  routes: Array<ModelRoute>,
  options: ProviderRoutingOptions,
  operationalSignals: GatewayProviderOperationalSignals | undefined,
): Array<ModelRoute> {
  if (routes.length <= 1) {
    return routes;
  }

  if (options.sortPartition === "model") {
    return groupRoutesByUpstreamModel(routes).flatMap((group) =>
      sortRoutesByExacto(
        group,
        { ...options, sortPartition: "none" },
        operationalSignals,
      ),
    );
  }

  const scoredRoutes = routes.map((route) => ({
    latencyScore: getRouteLatencyScore(route, operationalSignals),
    priceScore: getRoutePriceScore(route),
    route,
    throughputScore: getRouteThroughputScore(route, operationalSignals),
  }));
  const priceRange = readScoreRange(
    scoredRoutes.map((route) => route.priceScore),
  );
  const latencyRange = readScoreRange(
    scoredRoutes.map((route) => route.latencyScore),
  );
  const throughputRange = readScoreRange(
    scoredRoutes.map((route) => route.throughputScore),
  );

  return scoredRoutes
    .sort((left, right) => {
      const preference = compareRouteOperationalPreference(
        left.route,
        right.route,
        options,
        operationalSignals,
      );

      if (preference !== 0) {
        return preference;
      }

      return (
        getExactoCompatibilityScore(left, {
          latencyRange,
          priceRange,
          throughputRange,
        }) -
        getExactoCompatibilityScore(right, {
          latencyRange,
          priceRange,
          throughputRange,
        })
      );
    })
    .map((route) => route.route);
}

function groupRoutesByUpstreamModel(routes: Array<ModelRoute>) {
  const groups = new Map<string, Array<ModelRoute>>();

  for (const route of routes) {
    const group = groups.get(route.upstreamModel) ?? [];

    group.push(route);
    groups.set(route.upstreamModel, group);
  }

  return [...groups.values()];
}

function getExactoCompatibilityScore(
  route: {
    latencyScore: number;
    priceScore: number;
    throughputScore: number;
  },
  ranges: {
    latencyRange: ScoreRange;
    priceRange: ScoreRange;
    throughputRange: ScoreRange;
  },
) {
  // OpenRouter publishes `exacto` as a provider sort mode, but its proprietary
  // ranking formula is not part of the public contract. Keep our compatibility
  // behavior explicit and maintainable: choose the best balanced route across
  // price, latency, and throughput using normalized scores.
  const normalizedPrice = normalizeLowerIsBetter(
    route.priceScore,
    ranges.priceRange,
  );
  const normalizedLatency = normalizeLowerIsBetter(
    route.latencyScore,
    ranges.latencyRange,
  );
  const normalizedThroughput = normalizeHigherIsBetter(
    route.throughputScore,
    ranges.throughputRange,
  );

  return normalizedPrice + normalizedLatency + normalizedThroughput;
}

type ScoreRange = {
  max: number;
  min: number;
};

function readScoreRange(values: Array<number>): ScoreRange {
  const finiteValues = values.filter(Number.isFinite);

  if (finiteValues.length === 0) {
    return { max: 0, min: 0 };
  }

  return {
    max: Math.max(...finiteValues),
    min: Math.min(...finiteValues),
  };
}

function normalizeLowerIsBetter(value: number, range: ScoreRange) {
  if (!Number.isFinite(value)) {
    return 1;
  }

  if (range.max === range.min) {
    return 0;
  }

  return (value - range.min) / (range.max - range.min);
}

function normalizeHigherIsBetter(value: number, range: ScoreRange) {
  if (!Number.isFinite(value)) {
    return 1;
  }

  if (range.max === range.min) {
    return 0;
  }

  return (range.max - value) / (range.max - range.min);
}

function getRoutePriceScore(route: ModelRoute) {
  const pricing = findRoutePricing(route);

  if (!pricing) {
    return Number.MAX_SAFE_INTEGER;
  }

  return pricing.inputPerMillionUsd + pricing.outputPerMillionUsd;
}

function getRouteLatencyScore(
  route: ModelRoute,
  operationalSignals?: GatewayProviderOperationalSignals,
) {
  return (
    readProviderRoutingSignal(route.provider, operationalSignals)?.latencyMs ??
    Number.MAX_SAFE_INTEGER
  );
}

function getRouteThroughputScore(
  route: ModelRoute,
  operationalSignals?: GatewayProviderOperationalSignals,
) {
  return (
    readProviderRoutingSignal(route.provider, operationalSignals)
      ?.throughputTokensPerSecond ?? 0
  );
}

function readProviderRoutingSignal(
  provider: ProviderId,
  operationalSignals?: GatewayProviderOperationalSignals,
) {
  const liveSignal = operationalSignals?.[provider];

  if (!liveSignal) {
    return undefined;
  }

  return {
    // Runtime routing compares milliseconds, while collected endpoint
    // telemetry stores seconds. Convert only the measured value.
    latencyMs:
      liveSignal.latencyLast30m.p50 == null
        ? null
        : Math.round(liveSignal.latencyLast30m.p50 * 1000),
    throughputTokensPerSecond: liveSignal.throughputLast30m.p50,
  };
}

function readProviderRouteSignalSnapshot(
  route: ModelRoute,
  operationalSignals?: GatewayProviderOperationalSignals,
): ProviderRouteSignalSnapshot {
  const liveSignal = operationalSignals?.[route.provider];

  if (liveSignal) {
    return {
      latency_ms:
        liveSignal.latencyLast30m.p50 == null
          ? null
          : Math.round(liveSignal.latencyLast30m.p50 * 1000),
      source: "live",
      throughput_tokens_per_second: liveSignal.throughputLast30m.p50,
      uptime_last_30m: liveSignal.uptimeLast30m,
    };
  }

  return {
    latency_ms: null,
    source: "none",
    throughput_tokens_per_second: null,
    uptime_last_30m: null,
  };
}

function findRoutePricing(route: ModelRoute) {
  const model = findRouteModel(route);

  return model
    ? {
        inputPerMillionUsd: getModelMaxInputPricePerMillionUsd(model),
        outputPerMillionUsd: getModelMaxOutputPricePerMillionUsd(model),
      }
    : null;
}

function findRouteModel(route: ModelRoute): GatewayModel | null {
  return (
    gatewayModels.find(
      (candidate) =>
        candidate.provider === route.provider &&
        candidate.upstreamModel === route.upstreamModel,
    ) ?? null
  );
}

function findProvider(providerId: ProviderId) {
  return (
    gatewayProviders.find((provider) => provider.id === providerId) ?? null
  );
}

function readPositiveNumber(input: unknown) {
  const value = typeof input === "number" ? input : Number(input);

  return Number.isFinite(value) && value >= 0 ? value : null;
}

function readLatencySecondsAsMs(input: unknown) {
  const seconds = readPositiveNumberOrPercentile(input);

  return seconds === null ? null : seconds * 1000;
}

function dedupeRoutes(routes: Array<ModelRoute>) {
  const seen = new Set<string>();

  return routes.filter((route) => {
    const key = `${route.provider}:${route.upstreamModel}`;

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}
