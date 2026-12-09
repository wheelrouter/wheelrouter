import { type GatewayModel, type ModelRoute } from "#/lib/ai/models";
import { getGpt6ChatRequestError } from "#/lib/ai/openai-gpt6";
import { openAIError } from "#/lib/gateway-core/openai-compatible";
import { executeChatCompletionRoute } from "#/lib/provider-adapters/chat-completions.server";
import {
  explainProviderRouteCandidates,
  readConfiguredFallbacks,
  resolveProviderRoutes,
} from "#/lib/routing-policy/provider-routing";

export type ChatCompletionBeforeAttempt = (input: {
  credential: { id: string; label: string } | null;
  model: GatewayModel;
  providerChannelId?: string;
  route: ModelRoute;
}) => Promise<number | void>;

export type ChatCompletionBeforeManagedChannelFallback = (
  input: {
    attemptIndex: number;
    billingAttemptIndex: number;
    channelId: string;
    provider: ModelRoute["provider"];
    status: number;
  },
  failedResponse: Response,
) => Promise<boolean>;

export async function createChatCompletionForModel(
  model: GatewayModel,
  body: Record<string, unknown>,
  context: {
    apiKeyHash?: string;
    beforeAttempt?: ChatCompletionBeforeAttempt;
    beforeManagedProviderChannelFallback?: ChatCompletionBeforeManagedChannelFallback;
    requestSeed?: string;
    signal?: AbortSignal;
    userId?: string;
    workspaceId?: string | null;
  } = {},
) {
  const configuredFallbacks = readConfiguredFallbacks(model.id);
  const { getProviderOperationalSignals } = await import("#/lib/usage.server");
  const operationalSignals = await getProviderOperationalSignals();

  // Enforce the account-level data policy (Privacy settings) by injecting
  // provider routing defaults the user hasn't explicitly overridden in the
  // request. Skipped for anonymous requests.
  let effectiveBody = body;
  if (context.userId) {
    const [
      { getDataPolicyForUserId },
      { applyProviderDataDefaults, dataPolicyToProviderDefaults },
    ] = await Promise.all([
      import("#/lib/data-policy.server"),
      import("#/lib/ai/data-policy-routing"),
    ]);
    const policy = await getDataPolicyForUserId(context.userId);
    effectiveBody = applyProviderDataDefaults(
      body,
      dataPolicyToProviderDefaults(policy),
    );
  }

  const routeDiagnostics = explainProviderRouteCandidates({
    body: effectiveBody,
    configuredFallbacks,
    model,
    operationalSignals,
  });
  const routes: Array<ModelRoute> = resolveProviderRoutes({
    body: effectiveBody,
    configuredFallbacks,
    model,
    operationalSignals,
  });

  if (routes.length === 0) {
    return openAIError(
      "No provider route is available for this request.",
      400,
      "provider_route_unavailable",
    );
  }

  let response: Response | null = null;
  const attempts: Array<{
    byok: boolean;
    errorType?: string;
    latencyMs: number;
    model: string;
    provider: string;
    providerAttempts?: number;
    providerCode?: string;
    reason: string;
    retryAfterSeconds?: number;
    serviceTier?: string;
    status: number;
    upstreamId?: string;
  }> = [];

  for (const [index, route] of routes.entries()) {
    if (context.signal?.aborted) return requestCancelledResponse();
    if (route.provider === "openai") {
      const compatibilityError = getGpt6ChatRequestError(effectiveBody, route.upstreamModel);
      if (compatibilityError) return compatibilityError;
    }
    const byokCredentials = context.userId
      ? await findByokCredentialsForRoute({
          apiKeyHash: context.apiKeyHash,
          modelId: model.id,
          provider: route.provider,
          userId: context.userId,
          workspaceId: context.workspaceId ?? null,
        })
      : [];
    const routeCredentials =
      route.provider === "openrouter"
        ? buildOpenRouterByokRouteAttempts(byokCredentials)
        : buildByokRouteAttempts(
            byokCredentials,
            model.billingMode === "external_byok",
          );

    if (
      (route.provider === "openrouter" ||
        model.billingMode === "external_byok") &&
      routeCredentials.length === 0
    ) {
      const isOpenRouter = route.provider === "openrouter";
      response = openAIError(
        isOpenRouter
          ? "An active OpenRouter BYOK credential is required for this model."
          : "An active provider BYOK credential is required for this model.",
        400,
        isOpenRouter ? "openrouter_byok_required" : "provider_byok_required",
        "invalid_request_error",
        "model",
      );
      return withGatewayRoutingHeaders(response, {
        attempts,
        byokCredentialId: null,
        byokCredentialLabel: null,
        filteredRoutes: routeDiagnostics
          .filter((route) => !route.eligible)
          .map((route) => ({
            model: route.upstreamModel,
            provider: route.provider,
            reasons: route.reasons,
          })),
        fallbackUsed: false,
        latencyMs: null,
        provider: route.provider,
        routeCount: routes.length,
        routeIndex: index,
        routeTrace: routes.map(formatRouteTrace),
        throughputTokensPerSecond: null,
        upstreamModel: route.upstreamModel,
        uptimeLast30m: null,
      });
    }

    for (const [
      credentialIndex,
      attemptCredential,
    ] of routeCredentials.entries()) {
      if (context.signal?.aborted) return requestCancelledResponse();
      let billingAttemptIndex: number | void = undefined;
      const attemptStartedAt = Date.now();
      let usedManagedProviderChannel = false;
      let attemptResponse: Response | null = null;

      if (
        attemptCredential === null &&
        context.userId &&
        process.env.PROVIDER_CHANNEL_RUNTIME_ENABLED === "true"
      ) {
        const { dispatchChatCompletionThroughProviderChannel } = await import(
          "#/lib/ai/providers/provider-channel-chat-dispatch.server"
        );
        const managedResponse =
          await dispatchChatCompletionThroughProviderChannel({
            beforeAttempt: context.beforeAttempt,
            beforeFallback: context.beforeManagedProviderChannelFallback,
            body: effectiveBody,
            model,
            requestSeed: context.requestSeed,
            route,
            signal: context.signal,
          });
        if (managedResponse) {
          attemptResponse = managedResponse;
          usedManagedProviderChannel = true;
          billingAttemptIndex = readBillingAttemptIndex(managedResponse);
        }
      }

      if (!usedManagedProviderChannel) {
        billingAttemptIndex = await context.beforeAttempt?.({
          credential: attemptCredential,
          model,
          route,
        });
        attemptResponse = await executeChatCompletionRoute({
          body: effectiveBody,
          byokCredential: attemptCredential,
          gatewayModelId: model.id,
          route,
          signal: context.signal,
          supportedParameters: model.supportedParameters,
        });
      }
      if (!attemptResponse) {
        return openAIError(
          "The provider route did not return a response.",
          502,
          "provider_response_missing",
          "api_error",
        );
      }
      response = attemptResponse;
      attempts.push({
        byok: Boolean(attemptCredential),
        latencyMs: Date.now() - attemptStartedAt,
        model: route.upstreamModel,
        provider: route.provider,
        reason: readRouteAttemptReason(attemptResponse.status),
        ...readProviderAttemptResponseMetadata(attemptResponse),
        status: attemptResponse.status,
      });

      if (context.signal?.aborted) return attemptResponse;

      // A managed channel is a platform-funded attempt. Until per-channel
      // usage is reconciled synchronously, do not issue a second platform
      // dispatch after an unknown-cost response.
      if (usedManagedProviderChannel) {
        const selectedTelemetry = operationalSignals[route.provider];
        return withGatewayRoutingHeaders(attemptResponse, {
          attempts,
          byokCredentialId: null,
          byokCredentialLabel: null,
          filteredRoutes: routeDiagnostics
            .filter((candidate) => !candidate.eligible)
            .map((candidate) => ({
              model: candidate.upstreamModel,
              provider: candidate.provider,
              reasons: candidate.reasons,
            })),
          fallbackUsed: false,
          latencyMs:
            selectedTelemetry?.latencyLast30m.p50 == null
              ? null
              : Math.round(selectedTelemetry.latencyLast30m.p50 * 1000),
          provider: route.provider,
          routeCount: routes.length,
          routeIndex: index,
          routeTrace: routes.map(formatRouteTrace),
          throughputTokensPerSecond:
            selectedTelemetry?.throughputLast30m.p50 ?? null,
          upstreamModel: route.upstreamModel,
          uptimeLast30m: selectedTelemetry?.uptimeLast30m ?? null,
          billingAttemptIndex:
            typeof billingAttemptIndex === "number"
              ? billingAttemptIndex
              : null,
        });
      }

      const hasCredentialFallback =
        credentialIndex < routeCredentials.length - 1;
      const hasRouteFallback = index < routes.length - 1;
      const shouldUseCredentialFallback =
        hasCredentialFallback && attemptResponse.status >= 400;
      const shouldUseRouteFallback =
        hasRouteFallback && shouldFallback(attemptResponse.status);

      if (shouldUseCredentialFallback || shouldUseRouteFallback) {
        continue;
      }

      const selectedTelemetry = operationalSignals[route.provider];

      return withGatewayRoutingHeaders(attemptResponse, {
        attempts,
        byokCredentialId: attemptCredential?.id ?? null,
        byokCredentialLabel: attemptCredential?.label ?? null,
        filteredRoutes: routeDiagnostics
          .filter((route) => !route.eligible)
          .map((route) => ({
            model: route.upstreamModel,
            provider: route.provider,
            reasons: route.reasons,
          })),
        fallbackUsed: attempts.length > 1,
        latencyMs:
          selectedTelemetry?.latencyLast30m.p50 == null
            ? null
            : Math.round(selectedTelemetry.latencyLast30m.p50 * 1000),
        provider: route.provider,
        routeCount: routes.length,
        routeIndex: index,
        routeTrace: routes.map(formatRouteTrace),
        throughputTokensPerSecond:
          selectedTelemetry?.throughputLast30m.p50 ?? null,
        upstreamModel: route.upstreamModel,
        uptimeLast30m: selectedTelemetry?.uptimeLast30m ?? null,
        billingAttemptIndex:
          typeof billingAttemptIndex === "number" ? billingAttemptIndex : null,
      });
    }
  }

  return response!;
}

function readBillingAttemptIndex(response: Response) {
  const value = response.headers.get("x-gateway-billing-attempt-index");
  if (!value || !/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

function requestCancelledResponse() {
  return openAIError(
    "Request cancelled.",
    499,
    "request_cancelled",
    "api_error",
  );
}

export function buildByokRouteAttempts<T extends { isFallback: boolean }>(
  credentials: Array<T>,
  requireByok = false,
): Array<T | null> {
  const prioritized = credentials.filter(
    (credential) => !credential.isFallback,
  );
  const fallback = credentials.filter((credential) => credential.isFallback);

  return requireByok
    ? [...prioritized, ...fallback]
    : [...prioritized, null, ...fallback];
}

export function buildOpenRouterByokRouteAttempts<
  T extends { isFallback: boolean },
>(credentials: Array<T>) {
  return [
    ...credentials.filter((credential) => !credential.isFallback),
    ...credentials.filter((credential) => credential.isFallback),
  ];
}

function withGatewayRoutingHeaders(
  response: Response,
  routing: {
    attempts: Array<{
      byok: boolean;
      errorType?: string;
      latencyMs: number;
      model: string;
      provider: string;
      providerAttempts?: number;
      providerCode?: string;
      reason: string;
      retryAfterSeconds?: number;
      serviceTier?: string;
      status: number;
      upstreamId?: string;
    }>;
    byokCredentialId: string | null;
    byokCredentialLabel: string | null;
    filteredRoutes: Array<{
      model: string;
      provider: string;
      reasons: Array<string>;
    }>;
    fallbackUsed: boolean;
    latencyMs: number | null;
    provider: string;
    routeCount: number;
    routeIndex: number;
    routeTrace: Array<string>;
    throughputTokensPerSecond: number | null;
    upstreamModel: string;
    uptimeLast30m: number | null;
    billingAttemptIndex?: number | null;
  },
) {
  const headers = new Headers(response.headers);
  headers.set("x-gateway-fallback-used", String(routing.fallbackUsed));
  headers.set("x-gateway-provider", routing.provider);
  headers.set("x-gateway-route-count", String(routing.routeCount));
  headers.set("x-gateway-route-index", String(routing.routeIndex));
  headers.set(
    "x-gateway-route-attempts",
    encodeRouteAttempts(routing.attempts),
  );
  headers.set("x-gateway-route-summary", createGatewayRouteSummary(routing));
  headers.set("x-gateway-route-trace", routing.routeTrace.join(","));
  headers.set("x-gateway-upstream-model", routing.upstreamModel);
  headers.set("x-gateway-byok", String(Boolean(routing.byokCredentialId)));
  if (routing.billingAttemptIndex != null) {
    headers.set(
      "x-gateway-billing-attempt-index",
      String(routing.billingAttemptIndex),
    );
  }

  if (routing.filteredRoutes.length > 0) {
    headers.set(
      "x-gateway-filtered-routes",
      encodeFilteredRoutes(routing.filteredRoutes),
    );
  }

  if (routing.byokCredentialId) {
    headers.set("x-gateway-byok-credential-id", routing.byokCredentialId);
  }

  if (routing.byokCredentialLabel) {
    headers.set("x-gateway-byok-credential-label", routing.byokCredentialLabel);
  }

  // These OpenRouter-style operational hints are intentionally exposed as
  // headers first. JSON responses can opt into the same values via
  // `openrouter_metadata`, while streaming clients can still inspect routing
  // decisions without waiting for a terminal JSON payload.
  if (routing.latencyMs !== null) {
    headers.set("x-gateway-route-latency-ms", String(routing.latencyMs));
  }

  if (routing.throughputTokensPerSecond !== null) {
    headers.set(
      "x-gateway-route-throughput-tps",
      String(routing.throughputTokensPerSecond),
    );
  }

  if (routing.uptimeLast30m !== null) {
    headers.set("x-gateway-route-uptime-30m", String(routing.uptimeLast30m));
  }

  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
}

function formatRouteTrace(route: ModelRoute) {
  return `${route.provider}:${route.upstreamModel}`;
}

function encodeRouteAttempts(
  attempts: Array<{
    byok: boolean;
    errorType?: string;
    latencyMs: number;
    model: string;
    provider: string;
    providerAttempts?: number;
    providerCode?: string;
    reason: string;
    retryAfterSeconds?: number;
    serviceTier?: string;
    status: number;
    upstreamId?: string;
  }>,
) {
  // Keep the header compact and JSON-shaped. It is consumed only by our
  // metadata formatter, but readable enough for debugging curl responses.
  return JSON.stringify(attempts);
}

function readProviderAttemptResponseMetadata(response: Response) {
  const errorType = readBoundedHeader(response, ["x-provider-error-type"], 100);
  const providerAttempts = readBoundedIntegerHeader(
    response,
    "x-provider-attempts",
    1,
    100,
  );
  const providerCode = readBoundedHeader(response, ["x-provider-code"], 100);
  const retryAfterSeconds = readBoundedIntegerHeader(
    response,
    "retry-after",
    0,
    86_400,
  );
  const upstreamId = readBoundedHeader(response, [
    "x-request-id",
    "request-id",
    "openai-request-id",
    "x-groq-request-id",
  ]);
  const serviceTier = readBoundedHeader(response, [
    "x-service-tier",
    "openai-service-tier",
  ]);

  return {
    ...(errorType ? { errorType } : {}),
    ...(providerAttempts === null ? {} : { providerAttempts }),
    ...(providerCode ? { providerCode } : {}),
    ...(retryAfterSeconds === null ? {} : { retryAfterSeconds }),
    ...(serviceTier ? { serviceTier } : {}),
    ...(upstreamId ? { upstreamId } : {}),
  };
}

function readBoundedHeader(
  response: Response,
  names: Array<string>,
  maxLength = 200,
) {
  for (const name of names) {
    const value = response.headers.get(name)?.trim();
    if (value && value.length <= maxLength) return value;
  }
  return null;
}

function readBoundedIntegerHeader(
  response: Response,
  name: string,
  min: number,
  max: number,
) {
  const raw = response.headers.get(name)?.trim();
  if (!raw || !/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= min && value <= max
    ? value
    : null;
}

function encodeFilteredRoutes(
  routes: Array<{
    model: string;
    provider: string;
    reasons: Array<string>;
  }>,
) {
  // Match the attempt header: compact JSON for metadata parsing and curl-level
  // debugging without leaking request content or credentials.
  return JSON.stringify(routes);
}

export function createGatewayRouteSummary(input: {
  fallbackUsed: boolean;
  filteredRoutes: Array<unknown>;
  provider: string;
  routeCount: number;
  routeIndex: number;
}) {
  // Keep this header short, stable, and safe for support tickets: it exposes
  // route accounting only, never prompt content, user ids, or provider secrets.
  return [
    `available=${Math.max(input.routeCount, 0)}`,
    `selected=${input.provider}`,
    `attempt=${Math.max(input.routeIndex, 0) + 1}`,
    `filtered=${input.filteredRoutes.length}`,
    `fallback=${input.fallbackUsed}`,
  ].join(", ");
}

function shouldFallback(status: number) {
  return status === 429 || status >= 500;
}

function readRouteAttemptReason(status: number) {
  if (status >= 200 && status < 300) {
    return "selected";
  }

  if (status === 429) {
    return "rate_limited";
  }

  if (status >= 500) {
    return "upstream_error";
  }

  return "terminal_error";
}

async function findByokCredentialsForRoute(input: {
  apiKeyHash?: string;
  modelId: string;
  provider: ModelRoute["provider"];
  userId: string;
  workspaceId: string | null;
}) {
  const { findByokCredentialsForRoute: findCredentials } =
    await import("#/lib/byok.server");

  return findCredentials(input);
}
