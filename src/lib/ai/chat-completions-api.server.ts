import { normalizeManagedTextBody } from '#/lib/sub2api-managed-text-policy.server';
import { getPlatformModelPolicyError } from '#/lib/platform-model-policy.server';
import { InferenceAdmissionLimitError, createInferenceAdmissionErrorResponse } from "#/lib/inference-admission.server";
import { resolveChatAutoRouter } from '#/lib/ai/auto-router-resolution.server';
import type {
  CallableGatewayCatalogExternalSource,
  CallableGatewayCatalogExternalWorkDecision,
} from "#/lib/ai/runtime-model-catalog.server";
import {
  estimateModelCostMicroUsd,
  findGatewayModel,
  findGatewayModelInCatalog,
  isModelAllowedByPolicy,
  type GatewayModel,
} from "#/lib/ai/models";
import { validateChatCompletionRequest } from "#/lib/ai/chat-request-validation";
import { getGpt6ChatRequestError } from "#/lib/ai/openai-gpt6";
import {
  applyChatServerToolResponseHeaders,
  ChatServerToolExecutionError,
  hasRequestedChatServerToolWork,
  prepareChatServerTools,
} from "#/lib/ai/server-tools";
import { readAppAttributionFromRequest } from "#/lib/gateway-core/app-attribution";
import { applyChatRequestTransforms } from "#/lib/gateway-core/chat-transforms";
import { readRequestedModelIds } from "#/lib/gateway-core/model-fallbacks";
import { parseGenerationRouteAttempts } from "#/lib/generation-route-attempts";
import {
  authenticateInferenceApiRequest,
  openAIError,
} from "#/lib/openai-compatible";
import type {
  ApiKeyRateLimit,
  ApiKeySpendLimit,
  LogUsageEventInput,
  UsageQuota,
  WorkspaceSpendLimit,
} from "#/lib/usage.server";
import {
  InsufficientPlatformCreditsError,
  PlatformCreditReservationConflictError,
  preparePlatformBillingReservation,
  releasePlatformBillingReservation,
  requireNewPlatformReservation,
  recordPendingPlatformStream,
  settlePlatformCredits,
} from "#/lib/inference-billing/platform-credit-reservation.server";
import {
  finalizeInferenceBillingRequest,
  finalizeInferenceBillingRequestPendingReconciliation,
  InferenceBillingReplayConflictError,
  markInferenceBillingAttemptDispatched,
  markInferenceBillingPendingReconciliation,
} from "#/lib/inference-billing/non-streaming-persistence.server";
import { finalizeManagedProviderChannelRetryableFailure } from "#/lib/inference-billing/provider-channel-retry-finalization.server";
import { mayRetryManagedProviderChannel } from "#/lib/inference-billing/provider-channel-retry-policy";
import { consumeProviderChannelAttemptAccountingEvidence } from "#/lib/provider-channel-attempt-accounting.server";
import {
  captureUsageBillingTerms,
  type UsageBillingTerms,
} from "#/lib/inference-billing/usage-billing-terms";
import {
  ApiKeyNoLongerAuthorizedError,
  ApiKeyTokenLimitExceededError,
  ApiKeyTokenReservationConflictError,
  applyApiKeyTokenLimitHeaders,
  finalizeApiKeyTokenReservation,
  markApiKeyTokenReservationDispatched,
  reserveApiKeyTokens,
} from "#/lib/api-key-token-limit.server";

class UnresolvedChatPlatformAttemptError extends Error {
  constructor() {
    super("A previous platform attempt has unresolved cost; another platform dispatch requires reconciliation.");
    this.name = "UnresolvedChatPlatformAttemptError";
  }
}

class ChatGuardrailRuntimeError extends Error {
  constructor(
    readonly decision: {
      code: string;
      guardrailId: string;
      guardrailName: string;
      message: string;
    },
    readonly modelId: string,
    readonly provider: string,
  ) {
    super(decision.message);
    this.name = "ChatGuardrailRuntimeError";
  }
}

type InferenceAuthResult = Exclude<
  Awaited<ReturnType<typeof authenticateInferenceApiRequest>>,
  Response
>;

export async function handleChatCompletionsApiPost(
  request: Request,
  context: {
    authenticated?: InferenceAuthResult;
    authorizeBeforeServerToolWork?: (input: {
      apiKeyId: string;
      creatorUserId: string;
      workspaceId: string | null;
    }) => Promise<boolean>;
    authorizeBeforeCatalogExternalWork?: (
      source: CallableGatewayCatalogExternalSource,
    ) => Promise<CallableGatewayCatalogExternalWorkDecision>;
    billingSurface?: "chat" | "responses";
  } = {},
) {
  const startedAt = Date.now();
  const appAttribution = readAppAttributionFromRequest(request);
  const includeRouterMetadata = readExperimentalRouterMetadataEnabled(request);
  const authResult =
    context.authenticated ?? (await authenticateInferenceApiRequest(request));

  if (authResult instanceof Response) {
    return authResult;
  }

  const authorizeBeforeCatalogExternalWork =
    context.authorizeBeforeCatalogExternalWork ??
    (async (source: CallableGatewayCatalogExternalSource) => {
      try {
        const { resolveApiKeyInferenceExternalWorkAuthorization } =
          await import("#/lib/api-keys.server");
        const authorization =
          await resolveApiKeyInferenceExternalWorkAuthorization({
            apiKeyId: authResult.apiKeyId,
            creatorUserId: authResult.creatorUserId,
            workspaceId: authResult.workspaceId,
          });
        if (!authorization) return "deny";
        return source === "workspace_byok" &&
          authorization === "exclude_workspace_byok"
          ? "exclude_workspace_byok"
          : "allow";
      } catch {
        return "deny";
      }
    });

  let billingIdentity: { gatewayRequestId: string; generationId: string };
  const idempotencyKey = request.headers.get("idempotency-key");
  try {
    billingIdentity = idempotencyKey !== null
      ? deriveChatBillingIdentity({
          apiKeyId: authResult.apiKeyId,
          surface: context.billingSurface,
          idempotencyKey,
          userId: authResult.userId,
          workspaceId: authResult.workspaceId,
        })
      : { gatewayRequestId: randomUUID(), generationId: randomUUID() };
  } catch {
    return openAIError(
      "Idempotency-Key must contain 1 to 255 visible ASCII characters.",
      400,
      "invalid_idempotency_key",
      "invalid_request_error",
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return openAIError("Request body must be valid JSON.", 400, "invalid_json");
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return openAIError(
      "Request body must be a JSON object.",
      400,
      "invalid_body",
    );
  }

  const textBody = normalizeManagedTextBody(body, new URL(request.url).pathname);
  if (textBody instanceof Response) return textBody;
  body = textBody;

  const validation = validateChatCompletionRequest(
    body as Record<string, unknown>,
  );

  if (!validation.ok) {
    return validation.response;
  }

  const transformResult = applyChatRequestTransforms(
    body as Record<string, unknown>,
  );
  const requestedPolicyError = getPlatformModelPolicyError(readRequestedModelIds(transformResult.body));
  if (requestedPolicyError) return requestedPolicyError;
  const resolution = await resolveChatAutoRouter(transformResult.body, authResult.allowedModels);
  if (resolution instanceof Response) return resolution;
  for (const id of readRequestedModelIds(resolution.body)) {
    const compatibilityError = getGpt6ChatRequestError(resolution.body, findGatewayModel(id)?.id ?? id);
    if (compatibilityError) return compatibilityError;
  }
  const resolvedPolicyError = getPlatformModelPolicyError(readRequestedModelIds(resolution.body));
  if (resolvedPolicyError) return resolvedPolicyError;
  if (hasRequestedChatServerToolWork(resolution.body)) {
    let authorized = false;
    try {
      const authorize =
        context.authorizeBeforeServerToolWork ??
        (await import("#/lib/api-keys.server"))
          .isApiKeyInferenceStillAuthorized;
      authorized = await authorize({
        apiKeyId: authResult.apiKeyId,
        creatorUserId: authResult.creatorUserId,
        workspaceId: authResult.workspaceId,
      });
    } catch {
      authorized = false;
    }

    if (!authorized) {
      return openAIError(
        "API key is no longer authorized.",
        403,
        "api_key_no_longer_authorized",
        "authentication_error",
      );
    }
  }
  let serverTools;
  try {
    serverTools = await prepareChatServerTools(resolution.body);
  } catch (error) {
    if (error instanceof ChatServerToolExecutionError) {
      return openAIError(
        error.message,
        error.status,
        error.code,
        "invalid_request_error",
      );
    }
    throw error;
  }
  let transformedBody = withChatOutputTokenLimit(serverTools.body);
  const isStreaming = transformedBody.stream === true;
  const observability = readOpenRouterObservability(transformedBody, request);
  let requestedModels: Array<GatewayModel>;
  try {
    requestedModels = await readRequestedModels(
      transformedBody,
      {
        apiKeyId: authResult.apiKeyId,
        apiKeyHash: authResult.apiKeyHash,
        userId: authResult.userId,
        workspaceId: authResult.workspaceId,
      },
      { authorizeBeforeExternalWork: authorizeBeforeCatalogExternalWork },
    );
  } catch (error) {
    if (error instanceof Error && error.message === 'managed_core_insufficient_balance') {
      return openAIError('Insufficient credits.', 402, 'insufficient_credits');
    }
    if (isCallableGatewayCatalogAuthorizationError(error)) {
      return openAIError(
        "API key is no longer authorized.",
        403,
        "api_key_no_longer_authorized",
        "authentication_error",
      );
    }
    throw error;
  }
  const model = requestedModels[0] ?? null;
  const guaranteedExternalByok =
    process.env.SUB2API_MANAGED_ENABLED !== 'true' &&
    requestedModels.length > 0 &&
    requestedModels.every((model) => model.billingMode === "external_byok");
  const estimatedMaxCompletionTokens = readRequestedMaxTokens(transformedBody);
  const estimatedPromptTokens =
    estimateChatAuthorizationPromptTokens(transformedBody);

  let rateLimit: ApiKeyRateLimit | null = null;
  let spendLimit: ApiKeySpendLimit | null = null;
  let workspaceSpendLimit: WorkspaceSpendLimit | null = null;
  let quota: UsageQuota | null = null;
  let estimatedMaxCostMicroUsd = 0;
  let response: Response | null = null;
  let responseCacheHit = false;
  let cachedAdmissionId: string | null = null;
  let guardrailFlagCount = 0;
  let guardrailRedactionCount = 0;
  let responseCacheDisabledByDataPolicy = false;
  const responseCacheRequested =
    typeof transformedBody.prompt_cache_key === "string" &&
    transformedBody.prompt_cache_key.trim().length > 0;
  const preparedPlatformAttempts = new Map<
    number,
    PreparedChatBillingAttempt
  >();
  const tokenAttemptReservations = new Map<
    number,
    PreparedChatTokenAttempt
  >();
  let nextBillingAttemptIndex = 0;

  if (model) {
    if (
      authResult.allowedModels.length > 0 &&
      requestedModels.some(
        (item) => !isModelAllowedByPolicy(item.id, authResult.allowedModels),
      )
    ) {
      return openAIError(
        "This API key is not allowed to use the requested model.",
        403,
        "model_not_allowed",
        "permission_error",
      );
    }

    const {
      getApiKeyRateLimit,
      getApiKeySpendLimit,
      getUsageQuotaForUser,
      getWorkspaceSpendLimit,
    } = await import("#/lib/usage.server");
    rateLimit = await getApiKeyRateLimit(
      authResult.apiKeyId,
      authResult.requestsPerMinute,
    );

    if (!rateLimit.allowed) {
      const response = createApiKeyRateLimitError(rateLimit);
      const { applyLimitHeaders } = await import("#/lib/usage.server");
      applyLimitHeaders(response, { quota, rateLimit });
      return response;
    }

    quota = await getUsageQuotaForUser(authResult.userId);
    spendLimit = await getApiKeySpendLimit(
      authResult.apiKeyId,
      authResult.monthlyBudgetMicroUsd,
      authResult.budgetResetInterval,
      authResult.includeByokUsageInLimits,
    );
    workspaceSpendLimit = await getWorkspaceSpendLimit({
      workspaceId: authResult.workspaceId,
    });

    if (!quota.allowed && quota.reason === "daily_request_limit") {
      const response = openAIError(
        "Daily request limit exceeded.",
        429,
        quota.reason,
        "rate_limit_error",
      );
      const { applyLimitHeaders } = await import("#/lib/usage.server");
      applyLimitHeaders(response, { quota, rateLimit });
      return response;
    }

    estimatedMaxCostMicroUsd = guaranteedExternalByok
      ? 0
      : estimateMaxRequestedModelCostMicroUsd({
          completionTokens: estimatedMaxCompletionTokens,
          models: requestedModels,
          promptTokens: estimatedPromptTokens,
        });

    const { evaluateOpenRouterGuardrailsForRequest } =
      await import("#/lib/guardrails.server");
    for (const requestedModel of requestedModels) {
      const guardrailDecision = await evaluateOpenRouterGuardrailsForRequest({
        apiKeyHash: authResult.apiKeyHash,
        estimatedCostMicroUsd: estimatedMaxCostMicroUsd,
        modelId: requestedModel.id,
        provider: requestedModel.provider,
        userId: authResult.userId,
      });
      if (guardrailDecision) {
        const response = createGuardrailRuntimeError(guardrailDecision);
        const { logUsageRejectionEvent } = await import("#/lib/usage.server");
        const rejectionEvent = await logUsageRejectionEvent({
          apiKeyId: authResult.apiKeyId,
          apiKeyName: authResult.apiKeyName,
          appCategories: appAttribution.appCategories,
          appTitle: appAttribution.appTitle,
          appUrl: appAttribution.appUrl,
          apiType: "completions",
          errorMessage: guardrailDecision.code,
          latencyMs: Date.now() - startedAt,
          model: requestedModel.id,
          provider: requestedModel.provider,
          statusCode: 403,
          userId: authResult.userId,
          workspaceId: authResult.workspaceId,
        });
        response.headers.set("x-generation-id", rejectionEvent.id);
        return response;
      }
    }

    // Slice 1 of N: enforce blocked-keyword/regex content guardrails on the
    // request input before forwarding upstream. Provider-neutral: it inspects
    // the request messages only and never touches provider adapters.
    const guardrailInputText = readChatGuardrailInputText(transformedBody);
    if (guardrailInputText) {
      const { evaluateOpenRouterGuardrailContentForRequest } =
        await import("#/lib/guardrails.server");
      const contentDecision =
        await evaluateOpenRouterGuardrailContentForRequest({
          apiKeyHash: authResult.apiKeyHash,
          inputText: guardrailInputText,
          userId: authResult.userId,
        });
      if (contentDecision) {
        const response = createGuardrailRuntimeError(contentDecision);
        const { logUsageRejectionEvent } = await import("#/lib/usage.server");
        const rejectionEvent = await logUsageRejectionEvent({
          apiKeyId: authResult.apiKeyId,
          apiKeyName: authResult.apiKeyName,
          appCategories: appAttribution.appCategories,
          appTitle: appAttribution.appTitle,
          appUrl: appAttribution.appUrl,
          apiType: "completions",
          errorMessage: contentDecision.code,
          latencyMs: Date.now() - startedAt,
          model: model.id,
          provider: model.provider,
          statusCode: 403,
          userId: authResult.userId,
          workspaceId: authResult.workspaceId,
        });
        response.headers.set("x-generation-id", rejectionEvent.id);
        return response;
      }

      const { countOpenRouterGuardrailFlagsForRequest } =
        await import("#/lib/guardrails.server");
      guardrailFlagCount = await countOpenRouterGuardrailFlagsForRequest({
        apiKeyHash: authResult.apiKeyHash,
        inputText: guardrailInputText,
        userId: authResult.userId,
      });

      const redactableTexts = readChatGuardrailRedactableTexts(transformedBody);
      if (redactableTexts.length > 0) {
        const { redactOpenRouterGuardrailContentForRequest } =
          await import("#/lib/guardrails.server");
        const redaction = await redactOpenRouterGuardrailContentForRequest({
          apiKeyHash: authResult.apiKeyHash,
          inputTexts: redactableTexts,
          userId: authResult.userId,
        });
        guardrailRedactionCount = redaction.redactionCount;
        if (redaction.changed) {
          transformedBody = replaceChatGuardrailRedactableTexts(
            transformedBody,
            redaction.texts,
          );
        }
      }
    }

    if (responseCacheRequested && process.env.SUB2API_MANAGED_ENABLED !== 'true') {
      const [
        { getDataPolicyForUserId },
        { dataPolicyDisablesResponseCache },
        { readCachedChatCompletionResponse },
      ] = await Promise.all([
        import("#/lib/data-policy.server"),
        import("#/lib/ai/data-policy-routing"),
        import("#/lib/response-cache.server"),
      ]);
      const dataPolicy = await getDataPolicyForUserId(authResult.userId);
      responseCacheDisabledByDataPolicy = dataPolicyDisablesResponseCache(
        dataPolicy,
        requestedModels.map((requestedModel) => requestedModel.provider),
      );
      response = responseCacheDisabledByDataPolicy
        ? null
        : await readCachedChatCompletionResponse({
            apiKeyHash: authResult.apiKeyHash,
            body: transformedBody,
            userId: authResult.userId,
          });
      responseCacheHit = Boolean(response);
    }

    if (
      !responseCacheHit &&
      !guaranteedExternalByok &&
      !quota.allowed &&
      quota.reason === "monthly_cost_limit"
    ) {
      const rejection = openAIError(
        "Monthly estimated cost limit exceeded.",
        429,
        quota.reason,
        "rate_limit_error",
      );
      const { applyLimitHeaders } = await import("#/lib/usage.server");
      applyLimitHeaders(rejection, { quota, rateLimit });
      return rejection;
    }

    if (
      !responseCacheHit &&
      (!guaranteedExternalByok || authResult.includeByokUsageInLimits) &&
      spendLimit.budgetMicroUsd !== null &&
      spendLimit.remainingMicroUsd !== null &&
      (!spendLimit.allowed || estimatedMaxCostMicroUsd > spendLimit.remainingMicroUsd)
    ) {
      const response = openAIError(
        "API key monthly budget exceeded.",
        429,
        "key_monthly_budget_exceeded",
        "rate_limit_error",
      );
      const { applyLimitHeaders } = await import("#/lib/usage.server");
      applyLimitHeaders(response, { quota, rateLimit });
      applySpendLimitHeaders(response, spendLimit);
      return response;
    }

    if (
      !responseCacheHit &&
      !guaranteedExternalByok &&
      workspaceSpendLimit.budgetMicroUsd !== null &&
      workspaceSpendLimit.remainingMicroUsd !== null &&
      (workspaceSpendLimit.allowed === false ||
        estimatedMaxCostMicroUsd > workspaceSpendLimit.remainingMicroUsd)
    ) {
      const response = openAIError(
        `Workspace ${workspaceSpendLimit.resetInterval ?? "configured"} budget exceeded.`,
        403,
        `workspace_${workspaceSpendLimit.resetInterval ?? "configured"}_budget_exceeded`,
        "permission_error",
      );
      const { applyLimitHeaders, logUsageRejectionEvent } =
        await import("#/lib/usage.server");
      const rejectionEvent = await logUsageRejectionEvent({
        apiKeyId: authResult.apiKeyId,
        apiKeyName: authResult.apiKeyName,
        appCategories: appAttribution.appCategories,
        appTitle: appAttribution.appTitle,
        appUrl: appAttribution.appUrl,
        apiType: "completions",
        errorMessage: `workspace_${workspaceSpendLimit.resetInterval ?? "configured"}_budget_exceeded`,
        latencyMs: Date.now() - startedAt,
        model: model.id,
        provider: model.provider,
        statusCode: 403,
        userId: authResult.userId,
        workspaceId: authResult.workspaceId,
      });
      applyLimitHeaders(response, { quota, rateLimit });
      applyWorkspaceSpendLimitHeaders(response, workspaceSpendLimit);
      response.headers.set("x-generation-id", rejectionEvent.id);
      return response;
    }

    if (process.env.SUB2API_MANAGED_ENABLED === 'true') {
      const { handleManagedCoreInference } = await import('#/lib/sub2api-managed-inference.server');
      return handleManagedCoreInference({
        actor: authResult, request, body: transformedBody, model, endpoint: '/chat/completions',
        requestId: billingIdentity.gatewayRequestId, generationId: billingIdentity.generationId,
        estimatedTokens: estimatedPromptTokens + estimatedMaxCompletionTokens,
        estimatedCostMicroUsd: estimatedMaxCostMicroUsd,
        guardrailFlagCount,
        guardrailRedactionCount,
      });
    }

    if (!responseCacheHit) {
      const { hasSufficientCredits } = await import("#/lib/credits.server");
      const creditCheck = await hasSufficientCredits(
        authResult.userId,
        estimatedMaxCostMicroUsd,
      );

      if (!creditCheck.allowed) {
        const rejection = openAIError(
          "Insufficient credits.",
          402,
          "insufficient_credits",
          "billing_error",
        );
        const { applyLimitHeaders } = await import("#/lib/usage.server");
        applyLimitHeaders(rejection, { quota, rateLimit });
        rejection.headers.set(
          "x-credits-balance-micro-usd",
          String(creditCheck.balanceMicroUsd),
        );
        return rejection;
      }
    }
  }

  const { handleChatCompletion } =
    await import("#/lib/ai/chat-completions.server");

  try {
    if (responseCacheHit && response && model) {
      cachedAdmissionId = `cache:${randomUUID()}`;
      await reserveApiKeyTokens({
        apiKeyId: authResult.apiKeyId, requestId: cachedAdmissionId,
        admissionId: cachedAdmissionId, generationId: cachedAdmissionId,
        modelId: response.headers.get("x-gateway-model") ?? model.id,
        cachedRequest: true, estimatedTokens: 1, estimatedCostMicroUsd: 0,
        isByok: false, includeByokUsageInLimits: authResult.includeByokUsageInLimits,
      });
    }
    response ??= await handleChatCompletion(transformedBody, {
      apiKeyId: authResult.apiKeyId,
      apiKeyHash: authResult.apiKeyHash,
      authorizeBeforeCatalogExternalWork,
      requestSeed: billingIdentity.gatewayRequestId,
      resolvedAutoModel: resolution.selectedModel,
      beforeAttempt: !responseCacheHit
        ? async ({ credential, model: attemptModel, providerChannelId, route }) => {
            // Route selection can change the provider after the initial model
            // lookup. Re-evaluate the assigned guardrails at the final route
            // boundary so a fallback or BYOK route cannot bypass provider
            // allow/deny policy. This runs before reservations and dispatch.
            const { evaluateOpenRouterGuardrailsForRequest } =
              await import("#/lib/guardrails.server");
            const guardrailDecision =
              await evaluateOpenRouterGuardrailsForRequest({
                apiKeyHash: authResult.apiKeyHash,
                estimatedCostMicroUsd: estimatedMaxCostMicroUsd,
                modelId: attemptModel.id,
                provider: route.provider,
                userId: authResult.userId,
              });
            if (guardrailDecision) {
              throw new ChatGuardrailRuntimeError(
                guardrailDecision,
                attemptModel.id,
                route.provider,
              );
            }

            // This generation has one charge authorization, not a fresh budget
            // for each fallback. BYOK may continue, but another platform-funded
            // dispatch cannot consume the funds held for an unknown attempt.
            if (!credential && [...preparedPlatformAttempts.values()].some(
              (attempt) =>
                attempt.dispatchState === "dispatched" ||
                attempt.dispatchState === "unknown",
            )) {
              throw new UnresolvedChatPlatformAttemptError();
            }
            const attemptIndex = nextBillingAttemptIndex++;
            const tokenRequestId = createChatTokenReservationId(
              billingIdentity.gatewayRequestId,
              attemptIndex,
            );
            const tokenReservation = await reserveApiKeyTokens({
              admissionId: billingIdentity.gatewayRequestId, generationId: billingIdentity.generationId,
              modelId: attemptModel.id,
              estimatedCostMicroUsd: estimateModelCostMicroUsd({model: attemptModel, promptTokens: estimatedPromptTokens, completionTokens: estimatedMaxCompletionTokens}),
              apiKeyId: authResult.apiKeyId,
              estimatedTokens:
                estimatedPromptTokens + estimatedMaxCompletionTokens,
              includeByokUsageInLimits: authResult.includeByokUsageInLimits,
              isByok: Boolean(credential),
              requestId: tokenRequestId,
            });
            if (!tokenReservation.created) {
              throw new ApiKeyTokenReservationConflictError();
            }
            const tokenAttempt: PreparedChatTokenAttempt = {
              dispatchState: "prepared",
              requestId: tokenRequestId,
            };
            tokenAttemptReservations.set(attemptIndex, tokenAttempt);
            if (credential) {
              try {
                await markApiKeyTokenReservationDispatched({
                  apiKeyId: authResult.apiKeyId,
                  requestId: tokenRequestId,
                });
              } catch (error) {
                tokenAttempt.dispatchState = "unknown";
                throw error;
              }
              tokenAttempt.dispatchState = "dispatched";
              return attemptIndex;
            }
            const terms = createChatBillingTerms({
              apiKeyId: authResult.apiKeyId,
              authorizedPlatformChargeMicroUsd: estimatedMaxCostMicroUsd,
              gatewayRequestId: billingIdentity.gatewayRequestId,
              generationId: billingIdentity.generationId,
              model: attemptModel,
              provider: route.provider,
              surface: context.billingSurface,
              userId: authResult.userId,
              workspaceId: authResult.workspaceId,
            });
            const prepared = await preparePlatformBillingReservation({
              allowAdditionalAttempt: preparedPlatformAttempts.size > 0,
              attemptIndex,
              endpointRef: `${route.provider}:${context.billingSurface === "responses" ? "responses-tools" : "chat-completions"}`,
              providerChannelId: providerChannelId ?? null,
              terms,
              upstreamModelId: route.upstreamModel,
            });
            if (preparedPlatformAttempts.size === 0) {
              requireNewPlatformReservation(prepared.reservationCreated);
            }
            const trackedAttempt: PreparedChatBillingAttempt = {
              attemptId: prepared.attemptId,
              dispatchState: "prepared",
              terms,
            };
            preparedPlatformAttempts.set(attemptIndex, trackedAttempt);
            try {
              await markInferenceBillingAttemptDispatched({
                attemptIndex,
                requestId: billingIdentity.gatewayRequestId,
              });
            } catch (error) {
              trackedAttempt.dispatchState = "unknown";
              throw error;
            }
            trackedAttempt.dispatchState = "dispatched";
            try {
              await markApiKeyTokenReservationDispatched({
                apiKeyId: authResult.apiKeyId,
                requestId: tokenRequestId,
              });
            } catch (error) {
              tokenAttempt.dispatchState = "unknown";
              throw error;
            }
            tokenAttempt.dispatchState = "dispatched";
            return attemptIndex;
          }
        : undefined,
      beforeManagedProviderChannelFallback: !responseCacheHit
        ? (authorization, failedResponse) =>
            authorizeManagedProviderChannelFallback({
              authorization,
              failedResponse,
              preparedPlatformAttempts,
              tokenAttemptReservations,
            })
        : undefined,
      signal: request.signal,
      userId: authResult.userId,
      workspaceId: authResult.workspaceId,
    });
  } catch (error) {
    await Promise.allSettled([
      closePreparedChatReservationsOnError(preparedPlatformAttempts),
      closePreparedChatTokenReservationsOnError(tokenAttemptReservations),
    ]);
    if (error instanceof InferenceAdmissionLimitError) return createInferenceAdmissionErrorResponse(error);
    if (error instanceof ChatGuardrailRuntimeError) {
      const response = createGuardrailRuntimeError(error.decision);
      const { logUsageRejectionEvent } = await import("#/lib/usage.server");
      const rejectionEvent = await logUsageRejectionEvent({
        apiKeyId: authResult.apiKeyId,
        apiKeyName: authResult.apiKeyName,
        appCategories: appAttribution.appCategories,
        appTitle: appAttribution.appTitle,
        appUrl: appAttribution.appUrl,
        apiType: "completions",
        errorMessage: error.decision.code,
        latencyMs: Date.now() - startedAt,
        model: error.modelId,
        provider: error.provider,
        statusCode: 403,
        userId: authResult.userId,
        workspaceId: authResult.workspaceId,
      });
      response.headers.set("x-generation-id", rejectionEvent.id);
      return response;
    }
    if (error instanceof UnresolvedChatPlatformAttemptError) {
      return openAIError(
        error.message,
        503,
        "platform_attempt_pending_reconciliation",
        "api_error",
      );
    }
    if (
      error instanceof InferenceBillingReplayConflictError ||
      error instanceof PlatformCreditReservationConflictError ||
      error instanceof ApiKeyTokenReservationConflictError
    ) {
      return createChatIdempotencyConflictResponse();
    }
    if (error instanceof ApiKeyTokenLimitExceededError) {
      const rejection = openAIError(
        error.message,
        429,
        error.code,
        "rate_limit_error",
      );
      applyApiKeyTokenLimitHeaders(rejection, error);
      const { applyLimitHeaders } = await import("#/lib/usage.server");
      applyLimitHeaders(rejection, { quota, rateLimit });
      applySpendLimitHeaders(rejection, spendLimit);
      applyWorkspaceSpendLimitHeaders(rejection, workspaceSpendLimit);
      return rejection;
    }
    if (
      error instanceof ApiKeyNoLongerAuthorizedError ||
      isCallableGatewayCatalogAuthorizationError(error)
    ) {
      return openAIError(
        "API key is no longer authorized.",
        403,
        "api_key_no_longer_authorized",
        "authentication_error",
      );
    }
    if (error instanceof InsufficientPlatformCreditsError) {
      const rejection = openAIError(
        "Insufficient credits.",
        402,
        "insufficient_credits",
        "billing_error",
      );
      rejection.headers.set(
        "x-credits-balance-micro-usd",
        String(error.balanceMicroUsd),
      );
      return rejection;
    }
    throw error;
  }
  const routeAttempts = canonicalizeChatRouteAttempts(
    response.headers.get("x-gateway-route-attempts"),
  );

  if (routeAttempts) {
    response.headers.set("x-gateway-route-attempts", routeAttempts);
  } else {
    response.headers.delete("x-gateway-route-attempts");
  }
  const selectedBillingAttemptIndex = readChatBillingAttemptIndex(response);
  response.headers.delete("x-gateway-billing-attempt-index");

  if (responseCacheDisabledByDataPolicy) {
    response.headers.set("x-gateway-response-cache", "bypass-zdr");
  }

  // Keep the non-streaming cache copy separate from later response transforms.
  const responseCacheWriteEligible = shouldWriteResponseCache({
    responseCacheDisabledByDataPolicy,
    responseCacheHit,
    responseCacheRequested,
    responseOk: response.ok,
  });
  const responseCloneForCache =
    responseCacheWriteEligible && !isStreaming ? response.clone() : null;

  if (model) {
    const usage = isStreaming
      ? {}
      : await readUsageFromResponse(response.clone());
    const selectedTokenReservation =
      selectedBillingAttemptIndex == null
        ? undefined
        : tokenAttemptReservations.get(selectedBillingAttemptIndex);
    await Promise.allSettled(
      [...tokenAttemptReservations.entries()]
        .filter(
          ([attemptIndex, attempt]) =>
            attemptIndex !== selectedBillingAttemptIndex &&
            attempt.dispatchState !== "settled_zero_cost",
        )
        .map(([, attempt]) =>
          finalizeApiKeyTokenReservation({
            outcome:
              attempt.dispatchState === "prepared"
                ? { dispatched: false, kind: "failed" }
                : { dispatched: true, kind: "unknown" },
            requestId: attempt.requestId,
          }),
        ),
    );
    if (selectedTokenReservation && !isStreaming) {
      await finalizeChatTokenReservation(
        selectedTokenReservation,
        response.ok && hasReliableChatUsage(usage)
          ? {
              actualTokens: usage.promptTokens! + usage.completionTokens!,
              dispatched: true,
              kind: "succeeded",
            }
          : { dispatched: true, kind: "unknown" },
        billingIdentity.generationId,
      );
    } else if (selectedTokenReservation && isStreaming) {
      await finalizeChatTokenReservation(
        selectedTokenReservation,
        { dispatched: true, kind: "unknown" },
        billingIdentity.generationId,
      );
    }
    const selectedPlatformAttempt =
      selectedBillingAttemptIndex == null
        ? undefined
        : preparedPlatformAttempts.get(selectedBillingAttemptIndex);
    const billingTerms = selectedPlatformAttempt?.terms;
    const fallbackPlatformEntry = billingTerms
      ? undefined
      : [...preparedPlatformAttempts].at(-1);
    const hasUnknownPlatformAttempt = [...preparedPlatformAttempts].some(
      ([attemptIndex, attempt]) =>
        attemptIndex !== selectedBillingAttemptIndex &&
        (attempt.dispatchState === "dispatched" ||
          attempt.dispatchState === "unknown"),
    );
    if (!billingTerms && fallbackPlatformEntry) {
      const [, attempt] = fallbackPlatformEntry;
      await markInferenceBillingPendingReconciliation({
        requestId: attempt.terms.identity.gatewayRequestId,
      }).catch(() => undefined);
      preparedPlatformAttempts.clear();
    }
    if (billingTerms && !response.ok) {
      // A failed response (including a lost connection) cannot establish zero
      // provider cost. Keep the authorized funds held until reconciliation.
      await markInferenceBillingPendingReconciliation({
        requestId: billingTerms.identity.gatewayRequestId,
      }).catch(() => undefined);
      preparedPlatformAttempts.delete(selectedBillingAttemptIndex!);
    }
    const shouldFinalizeStreamingUsage =
      isStreaming && !responseCacheHit && response.ok && Boolean(response.body);
    const billingUsagePending =
      Boolean(billingTerms) &&
      response.ok &&
      !shouldFinalizeStreamingUsage &&
      !hasReliableChatUsage(usage);
    if (billingUsagePending) {
      await markInferenceBillingPendingReconciliation({
        requestId: billingIdentity.gatewayRequestId,
      });
    }
    const { findDeveloperAppForAttribution } =
      await import("#/lib/apps.server");
    const registeredApp = await findDeveloperAppForAttribution({
      appUrl: appAttribution.appUrl,
      userId: authResult.userId,
    }).catch(() => null);
    let selectedModel: GatewayModel;
    try {
      selectedModel = await readSelectedGatewayModel(response, model, {
        apiKeyId: authResult.apiKeyId,
        apiKeyHash: authResult.apiKeyHash,
        userId: authResult.userId,
        workspaceId: authResult.workspaceId,
      });
    } catch (error) {
      if (billingTerms && response.ok && !billingUsagePending) {
        await markInferenceBillingPendingReconciliation({
          requestId: billingIdentity.gatewayRequestId,
        }).catch(() => undefined);
      }
      throw error;
    }
    const uncachedCostMicroUsd = isStreaming
      ? responseCacheHit
        ? estimateModelCostMicroUsd({
            completionTokens: estimatedMaxCompletionTokens,
            model: selectedModel,
            promptTokens: 0,
          })
        : 0
      : estimateModelCostMicroUsd({
          completionTokens: usage.completionTokens,
          model: selectedModel,
          promptTokens: usage.promptTokens,
        });
    const costMicroUsd =
      response.ok && !responseCacheHit ? uncachedCostMicroUsd : 0;
    const billableUsage = responseCacheHit
      ? {
          completionTokens: 0,
          promptTokens: 0,
          totalTokens: 0,
        }
      : usage;
    const isByok = response.headers.get("x-gateway-byok") === "true";
    const { logUsageEvent } = await import("#/lib/usage.server");
    const finishReason = isStreaming
      ? null
      : await readFinishReason(response.clone());
    const usageInput: LogUsageEventInput = {
      id: cachedAdmissionId ?? billingIdentity.generationId,
      apiKeyId: authResult.apiKeyId,
      apiKeyName: authResult.apiKeyName,
      appCategories: appAttribution.appCategories,
      appId: registeredApp?.id,
      appTitle:
        appAttribution.appTitle ??
        registeredApp?.appTitle ??
        registeredApp?.name,
      appUrl: appAttribution.appUrl,
      byokCredentialId: readByokCredentialId(response),
      completionTokens: billableUsage.completionTokens,
      cachedTokens: responseCacheHit
        ? (usage.promptTokens ?? usage.cachedTokens)
        : usage.cachedTokens,
      cacheWriteTokens: responseCacheHit ? 0 : usage.cacheWriteTokens,
      cacheDiscountMicroUsd: response.ok
        ? responseCacheHit
          ? uncachedCostMicroUsd
          : usage.cacheDiscountMicroUsd
        : 0,
      costMicroUsd,
      finishReason,
      guardrailFlagCount,
      guardrailRedactionCount,
      model: selectedModel.id,
      promptTokens: billableUsage.promptTokens,
      errorMessage: usage.errorMessage,
      latencyMs: Date.now() - startedAt,
      providerRequestId: readProviderRequestId(response),
      inferenceBillingAttemptId: selectedPlatformAttempt?.attemptId ?? null,
      routeAttempts: response.headers.get("x-gateway-route-attempts"),
      responseCacheSourceId: readResponseCacheSourceId(response),
      provider: readGatewayProvider(response) ?? selectedModel.provider,
      isByok,
      ...observability,
      statusCode: response.status,
      streamed: isStreaming,
      streamAccountingClosedAt:
        isStreaming && !shouldFinalizeStreamingUsage ? new Date() : null,
      streamAccountingState: isStreaming
        ? shouldFinalizeStreamingUsage
          ? "pending"
          : "finalized"
        : null,
      totalTokens: billableUsage.totalTokens,
      userId: authResult.userId,
      workspaceId: authResult.workspaceId,
    };
    let usageEvent;
    if (shouldFinalizeStreamingUsage && billingTerms && !isByok) {
      // The reservation owns the generation id. Its usage event is inserted
      // atomically with the release/debit after the terminal usage frame.
      usageEvent = { id: billingIdentity.generationId };
    } else if (billingUsagePending) {
      usageEvent = { id: billingIdentity.generationId };
    } else if (billingTerms && response.ok && !isByok) {
      let settlement: Awaited<ReturnType<typeof settlePlatformCredits>>;
      try {
        settlement = await settlePlatformCredits({
          description: `Usage for ${selectedModel.id}`,
          terms: billingTerms,
          usage: { ...usageInput, id: billingIdentity.generationId },
        });
      } catch (error) {
        await markInferenceBillingPendingReconciliation({
          requestId: billingIdentity.gatewayRequestId,
        }).catch(() => undefined);
        throw error;
      }
      usageEvent = settlement.usageEvent;
      response.headers.set(
        "x-credits-balance-micro-usd",
        String(settlement.wallet.balanceMicroUsd),
      );
      try {
        const finalization = {
          attemptIndex: selectedBillingAttemptIndex!,
          platformChargeMicroUsd: costMicroUsd,
          providerRequestId: readProviderRequestId(response),
          requestId: billingIdentity.gatewayRequestId,
          upstreamCostMicroUsd: costMicroUsd,
        };
        if (hasUnknownPlatformAttempt) {
          await finalizeInferenceBillingRequestPendingReconciliation(
            finalization,
          );
        } else {
          await finalizeInferenceBillingRequest(finalization);
        }
      } catch {
        await markInferenceBillingPendingReconciliation({
          requestId: billingIdentity.gatewayRequestId,
        }).catch(() => undefined);
      }
    } else if (!isStreaming && response.ok && costMicroUsd > 0 && !isByok) {
      const { settleNonStreamingUsageBilling } =
        await import("#/lib/credits.server");
      const settlement = await settleNonStreamingUsageBilling({
        amountMicroUsd: costMicroUsd,
        description: `Usage for ${model.id}`,
        usage: usageInput,
      });
      usageEvent = settlement.usageEvent;
      response.headers.set(
        "x-credits-balance-micro-usd",
        String(settlement.wallet!.balanceMicroUsd),
      );
    } else {
      usageEvent = await logUsageEvent(usageInput);
    }

    // Snapshot targets while the request DB is open; network delivery runs
    // under the runtime background lifetime, independently of response latency.
    if (!shouldFinalizeStreamingUsage) {
      const { scheduleObservabilityTraceEvent } =
        await import("#/lib/observability-delivery.server");
      await scheduleObservabilityTraceEvent({
        event: {
          apiKeyHash: authResult.apiKeyHash,
          apiKeyName: authResult.apiKeyName,
          completionTokens: billableUsage.completionTokens,
          costMicroUsd,
          generationId: usageEvent.id,
          latencyMs: Date.now() - startedAt,
          model: selectedModel.id,
          promptTokens: billableUsage.promptTokens,
          provider: readGatewayProvider(response) ?? selectedModel.provider,
          statusCode: response.status,
          streamed: isStreaming,
          totalTokens: billableUsage.totalTokens,
        },
        userId: authResult.userId,
        workspaceId: authResult.workspaceId,
      });
    }

    if (responseCacheWriteEligible) {
      const { writeCachedChatCompletionResponse } =
        await import("#/lib/response-cache.server");
      const cacheWriteInputBase = {
        apiKeyHash: authResult.apiKeyHash,
        body: transformedBody,
        model: selectedModel.id,
        provider: readGatewayProvider(response) ?? selectedModel.provider,
        sourceGenerationId: usageEvent.id,
        userId: authResult.userId,
      };
      if (isStreaming) {
        const cacheHeaders = new Headers(response.headers);
        response = attachStreamingResponseCacheWriter(response, (bodyBytes) =>
          writeCachedChatCompletionResponse({
            ...cacheWriteInputBase,
            response: new Response(new Uint8Array(bodyBytes).buffer, {
              headers: cacheHeaders,
            }),
          }),
        );
      } else if (responseCloneForCache) {
        await writeCachedChatCompletionResponse({
          ...cacheWriteInputBase,
          response: responseCloneForCache,
        });
      }
    }
    // Expose the immutable usage event id so OpenRouter-compatible clients can
    // fetch generation metadata after the response without storing prompts.
    response.headers.set("x-generation-id", usageEvent.id);
    response = await attachGenerationIdToJsonResponse(response, usageEvent.id, {
      costMicroUsd,
      metadata:
        includeRouterMetadata && !responseCacheHit
          ? createOpenRouterMetadata({
              generationId: usageEvent.id,
              model: selectedModel,
              provider: readProviderPolicyForMetadata(transformedBody.provider),
              requestedModel: readRequestedModelSlug(transformedBody),
              response,
              transformsApplied: transformResult.appliedTransforms,
            })
          : undefined,
      modelId: selectedModel.id,
      zeroUsageTokens: responseCacheHit,
    });
    if (responseCacheHit && isStreaming) {
      response = await attachGenerationIdToStreamingCacheHitResponse(
        response,
        usageEvent.id,
      );
    }
    if (shouldFinalizeStreamingUsage) {
      const streamingFinalizer = selectedTokenReservation
        ? async (
            measured: ChatResponseUsage,
            input: StreamingUsageFinalizerInput,
          ) => {
            try {
              if (
                billingTerms &&
                !isByok &&
                selectedBillingAttemptIndex !== null
              ) {
                await finalizePlatformStreamingUsageEvent(measured, input, {
                  attemptIndex: selectedBillingAttemptIndex,
                  hasUnknownPlatformAttempt,
                  providerRequestId: readProviderRequestId(response!) ?? null,
                  terms: billingTerms,
                  usage: usageInput,
                });
              } else {
                await finalizeStreamingUsageEvent(measured, input);
              }
            } finally {
              if (shouldSettlePlatformStreamingUsage(measured)) {
                await finalizeChatTokenReservation(
                  selectedTokenReservation,
                  {
                    actualTokens:
                      measured.promptTokens! + measured.completionTokens!,
                    dispatched: true,
                    kind: "succeeded",
                  },
                  billingIdentity.generationId,
                );
              }
            }
          }
        : billingTerms && !isByok && selectedBillingAttemptIndex !== null
          ? (
              measured: ChatResponseUsage,
              input: StreamingUsageFinalizerInput,
            ) =>
              finalizePlatformStreamingUsageEvent(measured, input, {
                attemptIndex: selectedBillingAttemptIndex,
                hasUnknownPlatformAttempt,
                providerRequestId: readProviderRequestId(response!) ?? null,
                terms: billingTerms,
                usage: usageInput,
              })
          : undefined;
      response = attachStreamingUsageFinalizer(
        response,
        {
          apiKeyHash: authResult.apiKeyHash,
          apiKeyName: authResult.apiKeyName,
          generationId: usageEvent.id,
          isByok,
          model: selectedModel,
          provider: readGatewayProvider(response) ?? selectedModel.provider,
          startedAt,
          statusCode: response.status,
          userId: authResult.userId,
          workspaceId: authResult.workspaceId,
        },
        streamingFinalizer,
      );
    }

    if (!isStreaming && response.ok) {
      await retainGenerationContent({
        apiKeyId: authResult.apiKeyId,
        generationId: usageEvent.id,
        requestBody: transformedBody,
        response,
        userId: authResult.userId,
        workspaceId: authResult.workspaceId,
      });
    }
  }

  const { applyLimitHeaders } = await import("#/lib/usage.server");
  applyLimitHeaders(response, { quota, rateLimit });
  applySpendLimitHeaders(response, spendLimit);
  applyWorkspaceSpendLimitHeaders(response, workspaceSpendLimit);
  return applyChatServerToolResponseHeaders(response, serverTools.executions);
}

function isCallableGatewayCatalogAuthorizationError(error: unknown) {
  return (
    error instanceof Error &&
    error.name === "CallableGatewayCatalogAuthorizationError"
  );
}

export function createApiKeyRateLimitError(rateLimit: ApiKeyRateLimit) {
  return openAIError(
    `API key rate limit exceeded. Limit is ${rateLimit.limit} requests per minute.`,
    429,
    "rate_limit_exceeded",
    "rate_limit_error",
  );
}

export function shouldWriteResponseCache(input: {
  responseCacheDisabledByDataPolicy: boolean;
  responseCacheHit: boolean;
  responseCacheRequested: boolean;
  responseOk: boolean;
}) {
  return (
    input.responseCacheRequested &&
    input.responseOk &&
    !input.responseCacheHit &&
    !input.responseCacheDisabledByDataPolicy
  );
}

export function attachStreamingResponseCacheWriter(
  response: Response,
  onComplete: (bodyBytes: Uint8Array) => Promise<unknown> | unknown,
) {
  if (!response.body) return response;

  const chunks: Uint8Array[] = [];
  const tap = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      chunks.push(chunk.slice());
      controller.enqueue(chunk);
    },
    flush() {
      const bodyBytes = concatBytes(chunks);
      try {
        void Promise.resolve(onComplete(bodyBytes)).catch(() => undefined);
      } catch {
        // Response caching is best effort and must not fail a completed stream.
      }
    },
  });

  return new Response(response.body.pipeThrough(tap), {
    headers: response.headers,
    status: response.status,
    statusText: response.statusText,
  });
}

function concatBytes(chunks: Uint8Array[]) {
  const length = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

async function retainGenerationContent(input: {
  apiKeyId: string;
  generationId: string;
  requestBody: Record<string, unknown>;
  response: Response;
  userId: string;
  workspaceId: string | null;
}) {
  try {
    const responseBody = (await input.response.clone().json()) as Record<
      string,
      unknown
    >;
    const { buildGenerationContentSnapshot, saveGenerationContentIfEnabled } =
      await import("#/lib/generation-content.server");
    const snapshot = buildGenerationContentSnapshot({
      requestBody: input.requestBody,
      responseBody,
    });

    await saveGenerationContentIfEnabled({
      apiKeyId: input.apiKeyId,
      generationId: input.generationId,
      input: snapshot.input,
      output: snapshot.output,
      userId: input.userId,
      workspaceId: input.workspaceId,
    });
  } catch (error) {
    // Content retention is opt-in observability. Keep the model response healthy
    // even if a provider returns an unexpected JSON shape or storage is down.
    console.warn("Failed to process generation content snapshot.", error);
  }
}

export async function attachGenerationIdToJsonResponse(
  response: Response,
  generationId: string,
  options: {
    costMicroUsd?: number;
    metadata?: OpenRouterResponseMetadata;
    modelId?: string;
    zeroUsageTokens?: boolean;
  } = {},
) {
  if (!response.headers.get("content-type")?.includes("application/json")) {
    return response;
  }

  try {
    const json = (await response.clone().json()) as Record<string, unknown>;
    if (!response.ok) {
      if (
        !json.error ||
        typeof json.error !== "object" ||
        Array.isArray(json.error)
      ) {
        return response;
      }
      return Response.json(
        { error: json.error },
        {
          headers: response.headers,
          status: response.status,
          statusText: response.statusText,
        },
      );
    }
    const providerResponseId =
      typeof json.id === "string" ? json.id : undefined;
    const providerModel =
      typeof json.model === "string" ? json.model : undefined;
    const choices = normalizeOpenRouterChoices(json.choices);
    const normalizedJson = options.zeroUsageTokens
      ? Object.fromEntries(
          Object.entries(json).filter(([key]) => key !== "openrouter_metadata"),
        )
      : json;

    // OpenRouter clients commonly use the response `id` to query generation
    // metadata. Its model-fallback contract also returns the model ultimately
    // used in the `model` field. Preserve provider ids/model names separately
    // so observability and vendor support workflows still have upstream values.
    return Response.json(
      {
        ...normalizedJson,
        ...(choices ? { choices } : {}),
        id: generationId,
        model: options.modelId ?? json.model,
        provider_response_id: providerResponseId,
        service_tier:
          typeof json.service_tier === "string" ? json.service_tier : null,
        system_fingerprint:
          typeof json.system_fingerprint === "string"
            ? json.system_fingerprint
            : null,
        ...(providerModel && providerModel !== options.modelId
          ? { upstream_model: providerModel }
          : {}),
        ...(options.costMicroUsd !== undefined
          ? {
              usage: attachGatewayUsageCost(
                json.usage,
                options.costMicroUsd,
                options.zeroUsageTokens,
              ),
            }
          : {}),
        ...(options.metadata ? { openrouter_metadata: options.metadata } : {}),
      },
      {
        headers: response.headers,
        status: response.status,
        statusText: response.statusText,
      },
    );
  } catch {
    return response;
  }
}

export async function attachGenerationIdToStreamingCacheHitResponse(
  response: Response,
  generationId: string,
  created = Math.floor(Date.now() / 1000),
) {
  if (
    !response.ok ||
    !response.headers
      .get("content-type")
      ?.toLowerCase()
      .includes("text/event-stream")
  ) {
    return response;
  }

  try {
    const bodyText = await response.clone().text();
    const rewritten = bodyText
      .split(/(\r\n\r\n|\n\n|\r\r)/)
      .map((part, index) =>
        index % 2 === 0
          ? rewriteStreamingCacheHitEvent(part, generationId, created)
          : part,
      )
      .join("");

    return new Response(rewritten, {
      headers: response.headers,
      status: response.status,
      statusText: response.statusText,
    });
  } catch {
    return response;
  }
}

type StreamingUsageFinalizerInput = {
  apiKeyHash: string;
  apiKeyName?: string;
  generationId: string;
  isByok: boolean;
  model: GatewayModel;
  provider: string;
  startedAt: number;
  statusCode: number;
  userId: string;
  workspaceId?: string | null;
};

export function attachStreamingUsageFinalizer(
  response: Response,
  input: StreamingUsageFinalizerInput,
  finalize: typeof finalizeStreamingUsageEvent = finalizeStreamingUsageEvent,
) {
  if (!response.body) return response;

  const accumulator = createStreamingUsageAccumulator();
  const reader = response.body.getReader();
  let finalization: Promise<void> | null = null;
  const finalizeOnce = (outcome: "cancelled" | "completed" | "errored") => {
    if (finalization) return finalization;
    const measured = accumulator.finish();
    finalization = (async () => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await finalize(
            outcome === "completed"
              ? measured
              : {
                  ...measured,
                  errorMessage:
                    measured.errorMessage ??
                    (outcome === "cancelled"
                      ? "client_cancelled"
                      : "stream_read_failed"),
                  finishReason: measured.finishReason ?? outcome,
                  statusCode:
                    measured.statusCode ??
                    (outcome === "cancelled" ? 499 : 502),
                },
            input,
          );
          return;
        } catch (error) {
          if (attempt === 2) {
            console.warn("Failed to finalize streaming usage accounting.", {
              attempts: 3,
              error,
              generationId: input.generationId,
            });
            return;
          }
          await new Promise((resolve) =>
            setTimeout(resolve, attempt === 0 ? 25 : 100),
          );
        }
      }
    })();
    return finalization;
  };

  const meteredBody = new ReadableStream<Uint8Array>({
    async cancel(reason) {
      await Promise.allSettled([
        reader.cancel(reason),
        finalizeOnce("cancelled"),
      ]);
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          await finalizeOnce("completed");
          controller.close();
          return;
        }
        accumulator.push(value);
        controller.enqueue(value);
      } catch (error) {
        await finalizeOnce("errored");
        controller.error(error);
      }
    },
  });

  return new Response(meteredBody, {
    headers: response.headers,
    status: response.status,
    statusText: response.statusText,
  });
}

async function finalizeStreamingUsageEvent(
  measured: ChatResponseUsage,
  input: StreamingUsageFinalizerInput,
) {
  const statusCode =
    measured.statusCode ??
    (measured.finishReason === "error" ? 502 : input.statusCode);
  const hasMeasuredUsage =
    measured.promptTokens !== undefined &&
    measured.completionTokens !== undefined;
  const latencyMs = Date.now() - input.startedAt;
  if (!hasMeasuredUsage) {
    // Missing input/output usage cannot establish a zero charge. Keep the
    // existing pending accounting record recoverable without a wallet debit.
    const { and, eq } = await import("drizzle-orm");
    const { db } = await import("#/db");
    const { usageEvent } = await import("#/db/schema");
    await db
      .update(usageEvent)
      .set({
        errorMessage: measured.errorMessage ?? "stream_usage_unavailable",
        finishReason: measured.finishReason,
        latencyMs,
        statusCode: String(statusCode),
      })
      .where(
        and(
          eq(usageEvent.id, input.generationId),
          eq(usageEvent.userId, input.userId),
          eq(usageEvent.streamAccountingState, "pending"),
        ),
      );
    return;
  }
  const promptTokens = measured.promptTokens ?? 0;
  const completionTokens = measured.completionTokens ?? 0;
  const totalTokens = measured.totalTokens ?? promptTokens + completionTokens;
  const costMicroUsd = estimateModelCostMicroUsd({
    completionTokens,
    model: input.model,
    promptTokens,
  });
  const { finalizeStreamingUsageBilling } =
    await import("#/lib/credits.server");
  await finalizeStreamingUsageBilling({
    cacheWriteTokens: measured.cacheWriteTokens,
    cachedTokens: measured.cachedTokens,
    completionTokens,
    costMicroUsd,
    errorMessage:
      measured.errorMessage ??
      (hasMeasuredUsage ? undefined : "stream_usage_unavailable"),
    finishReason: measured.finishReason,
    isByok: input.isByok,
    latencyMs,
    promptTokens,
    statusCode,
    totalTokens,
    usageEventId: input.generationId,
    userId: input.userId,
  });

  const { scheduleObservabilityTraceEvent } =
    await import("#/lib/observability-delivery.server");
  await scheduleObservabilityTraceEvent({
    event: {
      apiKeyHash: input.apiKeyHash,
      apiKeyName: input.apiKeyName,
      completionTokens,
      costMicroUsd,
      generationId: input.generationId,
      latencyMs,
      model: input.model.id,
      promptTokens,
      provider: input.provider,
      statusCode,
      streamed: true,
      totalTokens,
    },
    userId: input.userId,
    workspaceId: input.workspaceId ?? null,
  });
}

async function finalizePlatformStreamingUsageEvent(
  measured: ChatResponseUsage,
  input: StreamingUsageFinalizerInput,
  reservation: {
    attemptIndex: number;
    hasUnknownPlatformAttempt: boolean;
    providerRequestId: string | null;
    terms: UsageBillingTerms;
    usage: LogUsageEventInput;
  },
) {
  let settlement: Awaited<ReturnType<typeof settlePlatformCredits>> | undefined;
  let settledUsage:
    | {
        completionTokens: number;
        costMicroUsd: number;
        latencyMs: number;
        promptTokens: number;
        totalTokens: number;
      }
    | undefined;
  const disposition = await runPlatformStreamingReservationFinalizer(measured, {
    holdPending: () => recordPendingPlatformStream({
      terms: reservation.terms,
      usage: {
        ...reservation.usage,
        costMicroUsd: null,
        errorMessage: measured.errorMessage ?? "stream_usage_unavailable",
        finishReason: measured.finishReason ?? "error",
        latencyMs: Date.now() - input.startedAt,
        statusCode: measured.statusCode ?? (measured.streamCompleted ? input.statusCode : 502),
        streamAccountingState: "pending",
        streamAccountingClosedAt: null,
      },
    }),
    settle: async (terminalUsage) => {
      const promptTokens = terminalUsage.promptTokens!;
      const completionTokens = terminalUsage.completionTokens!;
      const totalTokens =
        terminalUsage.totalTokens ?? promptTokens + completionTokens;
      const costMicroUsd = estimateModelCostMicroUsd({
        completionTokens,
        model: input.model,
        promptTokens,
      });
      const latencyMs = Date.now() - input.startedAt;
      settlement = await settlePlatformCredits({
        billingFinalization: {
          attemptIndex: reservation.attemptIndex,
          pendingReconciliation: reservation.hasUnknownPlatformAttempt,
          providerRequestId: reservation.providerRequestId,
          upstreamCostMicroUsd: costMicroUsd,
        },
        description: `Usage for ${input.model.id}`,
        terms: reservation.terms,
        usage: {
          ...reservation.usage,
          cacheWriteTokens: terminalUsage.cacheWriteTokens,
          cachedTokens: terminalUsage.cachedTokens,
          completionTokens,
          costMicroUsd,
          errorMessage: terminalUsage.errorMessage,
          finishReason: terminalUsage.finishReason,
          id: reservation.terms.identity.generationId,
          latencyMs,
          promptTokens,
          statusCode: terminalUsage.statusCode ?? input.statusCode,
          streamAccountingClosedAt: new Date(),
          streamAccountingState: "finalized",
          totalTokens,
        },
      });
      settledUsage = {
        completionTokens,
        costMicroUsd,
        latencyMs,
        promptTokens,
        totalTokens,
      };
    },
  });
  if (disposition === "held" || !settlement || !settledUsage) return;

  const { scheduleObservabilityTraceEvent } =
    await import("#/lib/observability-delivery.server");
  await scheduleObservabilityTraceEvent({
    event: {
      apiKeyHash: input.apiKeyHash,
      apiKeyName: input.apiKeyName,
      completionTokens: settledUsage.completionTokens,
      costMicroUsd: settledUsage.costMicroUsd,
      generationId: settlement.usageEvent.id,
      latencyMs: settledUsage.latencyMs,
      model: input.model.id,
      promptTokens: settledUsage.promptTokens,
      provider: input.provider,
      statusCode: measured.statusCode ?? input.statusCode,
      streamed: true,
      totalTokens: settledUsage.totalTokens,
    },
    userId: input.userId,
    workspaceId: input.workspaceId ?? null,
  }).catch(() => undefined);
}

export async function runPlatformStreamingReservationFinalizer(
  measured: ChatResponseUsage,
  operations: {
    holdPending: () => Promise<unknown>;
    settle: (usage: ChatResponseUsage) => Promise<unknown>;
  },
) {
  if (!shouldSettlePlatformStreamingUsage(measured)) {
    await operations.holdPending();
    return "held" as const;
  }
  await operations.settle(measured);
  return "settled" as const;
}

function createStreamingUsageAccumulator() {
  const decoder = new TextDecoder();
  let buffer = "";
  let latest: ChatResponseUsage = {};
  let streamCompleted = false;

  const processBufferedEvents = (flush = false) => {
    const separator = /(?:\r\n|\n|\r){2}/;
    let match = separator.exec(buffer);
    while (match?.index !== undefined) {
      processEvent(buffer.slice(0, match.index));
      buffer = buffer.slice(match.index + match[0].length);
      match = separator.exec(buffer);
    }
    if (flush && buffer) {
      processEvent(buffer);
      buffer = "";
    }
  };

  const processEvent = (eventText: string) => {
    const payload = eventText
      .split(/\r\n|\n|\r/)
      .map((line) => /^data:\s?(.*)$/.exec(line)?.[1])
      .filter((line): line is string => line !== undefined)
      .join("\n");
    if (!payload) return;
    if (payload.trim() === "[DONE]") {
      streamCompleted = true;
      return;
    }

    try {
      const parsed = JSON.parse(payload) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        return;
      const record = parsed as Record<string, unknown>;
      const usage = readStreamingUsageRecord(record);
      if (usage) latest = { ...latest, ...usage };
      const choices = Array.isArray(record.choices) ? record.choices : [];
      const finishReason = choices.find(
        (choice) =>
          choice && typeof choice === "object" && !Array.isArray(choice),
      ) as Record<string, unknown> | undefined;
      if (typeof finishReason?.finish_reason === "string") {
        latest.finishReason = finishReason.finish_reason;
      }
      const error = record.error;
      if (error && typeof error === "object" && !Array.isArray(error)) {
        const errorRecord = error as Record<string, unknown>;
        const message = errorRecord.message;
        if (typeof message === "string") latest.errorMessage = message;
        const statusCode =
          readErrorStatusCode(errorRecord.status) ??
          readErrorStatusCode(errorRecord.code);
        if (statusCode !== undefined) latest.statusCode = statusCode;
      }
    } catch {
      // Ignore keepalives and non-JSON provider diagnostics.
    }
  };

  return {
    finish() {
      buffer += decoder.decode();
      processBufferedEvents(true);
      return { ...latest, streamCompleted };
    },
    push(chunk: Uint8Array) {
      buffer += decoder.decode(chunk, { stream: true });
      processBufferedEvents();
    },
  };
}

function readErrorStatusCode(input: unknown) {
  return typeof input === "number" &&
    Number.isInteger(input) &&
    input >= 400 &&
    input <= 599
    ? input
    : undefined;
}

function readStreamingUsageRecord(record: Record<string, unknown>) {
  if (
    !record.usage ||
    typeof record.usage !== "object" ||
    Array.isArray(record.usage)
  ) {
    return null;
  }
  const usage = record.usage as Record<string, unknown>;
  const promptDetails =
    usage.prompt_tokens_details &&
    typeof usage.prompt_tokens_details === "object" &&
    !Array.isArray(usage.prompt_tokens_details)
      ? (usage.prompt_tokens_details as Record<string, unknown>)
      : {};
  return {
    cacheWriteTokens: readStreamingTokenCount(promptDetails.cache_write_tokens),
    cachedTokens: readStreamingTokenCount(promptDetails.cached_tokens),
    completionTokens: readStreamingTokenCount(usage.completion_tokens),
    promptTokens: readStreamingTokenCount(usage.prompt_tokens),
    totalTokens: readStreamingTokenCount(usage.total_tokens),
  } satisfies ChatResponseUsage;
}

function readStreamingTokenCount(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
}

export async function readUsageFromStreamingResponse(response: Response) {
  const accumulator = createStreamingUsageAccumulator();
  if (!response.body) return accumulator.finish();
  const reader = response.body.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    accumulator.push(value);
  }
  return accumulator.finish();
}

function rewriteStreamingCacheHitEvent(
  eventText: string,
  generationId: string,
  created: number,
) {
  const lineEnding = eventText.includes("\r\n")
    ? "\r\n"
    : eventText.includes("\r")
      ? "\r"
      : "\n";
  const lines = eventText.split(/\r\n|\n|\r/);
  const dataLines = lines
    .map((line, index) => {
      const match = /^(\s*data:\s?)(.*)$/.exec(line);
      return match
        ? { index, payload: match[2] ?? "", prefix: match[1] }
        : null;
    })
    .filter((line): line is NonNullable<typeof line> => Boolean(line));

  if (dataLines.length === 0) return eventText;
  const payload = dataLines.map((line) => line.payload).join("\n");
  if (payload.trim() === "[DONE]") return eventText;

  try {
    const parsed = JSON.parse(payload) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return eventText;
    }

    const normalized: Record<string, unknown> = {
      ...(parsed as Record<string, unknown>),
      created,
      id: generationId,
    };
    delete normalized.openrouter_metadata;
    if (
      normalized.usage &&
      typeof normalized.usage === "object" &&
      !Array.isArray(normalized.usage)
    ) {
      normalized.usage = attachGatewayUsageCost(normalized.usage, 0, true);
    }

    const dataIndexes = new Set(dataLines.map((line) => line.index));
    const firstDataLine = dataLines[0];
    return lines
      .flatMap((line, index) => {
        if (index === firstDataLine.index) {
          return [`${firstDataLine.prefix}${JSON.stringify(normalized)}`];
        }
        return dataIndexes.has(index) ? [] : [line];
      })
      .join(lineEnding);
  } catch {
    return eventText;
  }
}

function normalizeOpenRouterChoices(input: unknown) {
  if (!Array.isArray(input)) {
    return undefined;
  }

  return input.map((choice) => {
    if (!choice || typeof choice !== "object" || Array.isArray(choice)) {
      return choice;
    }

    const record = choice as Record<string, unknown>;
    const finishReason =
      typeof record.finish_reason === "string" ? record.finish_reason : null;

    // OpenRouter exposes a normalized `finish_reason` while also preserving the
    // provider-native value for debugging provider-specific stop behavior. Most
    // OpenAI-compatible upstreams already return normalized values, so mirror it
    // when an adapter has not supplied a distinct native reason.
    return {
      ...record,
      native_finish_reason:
        typeof record.native_finish_reason === "string"
          ? record.native_finish_reason
          : finishReason,
    };
  });
}

function attachGatewayUsageCost(
  usage: unknown,
  costMicroUsd: number,
  zeroUsageTokens = false,
) {
  const normalizedCostMicroUsd = Math.max(0, Math.round(costMicroUsd));
  const baseUsage =
    usage && typeof usage === "object" && !Array.isArray(usage)
      ? (usage as Record<string, unknown>)
      : {};
  const baseCostDetails =
    baseUsage.cost_details &&
    typeof baseUsage.cost_details === "object" &&
    !Array.isArray(baseUsage.cost_details)
      ? (baseUsage.cost_details as Record<string, unknown>)
      : {};
  const basePromptTokenDetails =
    baseUsage.prompt_tokens_details &&
    typeof baseUsage.prompt_tokens_details === "object" &&
    !Array.isArray(baseUsage.prompt_tokens_details)
      ? (baseUsage.prompt_tokens_details as Record<string, unknown>)
      : {};
  const baseCompletionTokenDetails =
    baseUsage.completion_tokens_details &&
    typeof baseUsage.completion_tokens_details === "object" &&
    !Array.isArray(baseUsage.completion_tokens_details)
      ? (baseUsage.completion_tokens_details as Record<string, unknown>)
      : {};

  // OpenRouter now returns usage accounting with the response. Keep the
  // OpenAI token fields intact, then add gateway-owned cost fields that are
  // deterministic from this request's model pricing and measured token usage.
  // Preserve provider-supplied token/cost details when they exist; the gateway
  // only fills conservative zero/defaults for fields it cannot observe yet.
  return {
    ...baseUsage,
    ...(zeroUsageTokens
      ? { completion_tokens: 0, prompt_tokens: 0, total_tokens: 0 }
      : {}),
    cost: normalizedCostMicroUsd / 1_000_000,
    cost_micro_usd: normalizedCostMicroUsd,
    is_byok: baseUsage.is_byok === true,
    cost_details: {
      ...baseCostDetails,
      gateway_cost: normalizedCostMicroUsd / 1_000_000,
      gateway_cost_micro_usd: normalizedCostMicroUsd,
      upstream_inference_cost: zeroUsageTokens
        ? 0
        : (baseCostDetails.upstream_inference_cost ?? null),
      upstream_inference_prompt_cost: zeroUsageTokens
        ? 0
        : (baseCostDetails.upstream_inference_prompt_cost ?? 0),
      upstream_inference_completions_cost: zeroUsageTokens
        ? 0
        : (baseCostDetails.upstream_inference_completions_cost ?? 0),
    },
    prompt_tokens_details: {
      audio_tokens: 0,
      cached_tokens: 0,
      cache_write_tokens: 0,
      video_tokens: 0,
      ...basePromptTokenDetails,
      ...(zeroUsageTokens
        ? {
            audio_tokens: 0,
            cached_tokens: 0,
            cache_write_tokens: 0,
            video_tokens: 0,
          }
        : {}),
    },
    completion_tokens_details: {
      accepted_prediction_tokens: 0,
      audio_tokens: 0,
      reasoning_tokens: 0,
      rejected_prediction_tokens: 0,
      ...baseCompletionTokenDetails,
      ...(zeroUsageTokens
        ? {
            accepted_prediction_tokens: 0,
            audio_tokens: 0,
            reasoning_tokens: 0,
            rejected_prediction_tokens: 0,
          }
        : {}),
    },
  };
}

type OpenRouterResponseMetadata = {
  attempt: number;
  attempts: Array<{
    model: string;
    provider: string;
    reason: string;
    status: number;
  }>;
  endpoints: {
    available: Array<{
      latency_ms: number | null;
      model: string;
      provider: string;
      route_index: number;
      selected: boolean;
      throughput_tokens_per_second: number | null;
      uptime_last_30m: number | null;
    }>;
    total: number;
  };
  filtered_routes: Array<{
    model: string;
    provider: string;
    reasons: Array<string>;
  }>;
  generation_id: string;
  is_byok: boolean;
  byok_credential_id: string | null;
  region: null;
  requested: string;
  routing_policy: RouterPolicyMetadata;
  strategy: string;
  summary: string;
  transforms: Array<string>;
};

type ChatResponseUsage = {
  cacheDiscountMicroUsd?: number;
  cachedTokens?: number;
  completionTokens?: number;
  errorMessage?: string;
  finishReason?: string | null;
  promptTokens?: number;
  cacheWriteTokens?: number;
  statusCode?: number;
  streamCompleted?: boolean;
  totalTokens?: number;
};

const chatBillingUuidNamespace = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";

export function deriveChatBillingIdentity(input: {
  apiKeyId: string;
  idempotencyKey: string;
  surface?: "chat" | "responses";
  userId: string;
  workspaceId: string | null;
}) {
  if (!/^[\x21-\x7e]{1,255}$/.test(input.idempotencyKey)) {
    throw new Error("Invalid Idempotency-Key.");
  }
  const scope = JSON.stringify([
    input.userId,
    input.workspaceId,
    input.apiKeyId,
    input.surface ?? "chat",
    input.idempotencyKey,
  ]);
  return {
    gatewayRequestId: chatBillingUuidV5(`ai-gateway:chat:request:v1:${scope}`),
    generationId: chatBillingUuidV5(`ai-gateway:chat:generation:v1:${scope}`),
  };
}

function chatBillingUuidV5(name: string) {
  const namespaceBytes = Buffer.from(
    chatBillingUuidNamespace.replaceAll("-", ""),
    "hex",
  );
  const digest = createHash("sha1")
    .update(namespaceBytes)
    .update(name, "utf8")
    .digest()
    .subarray(0, 16);
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function hasReliableChatUsage(usage: ChatResponseUsage) {
  return (
    Number.isSafeInteger(usage.promptTokens) &&
    usage.promptTokens! >= 0 &&
    Number.isSafeInteger(usage.completionTokens) &&
    usage.completionTokens! >= 0
  );
}

export function shouldSettlePlatformStreamingUsage(usage: ChatResponseUsage) {
  return (
    usage.streamCompleted === true &&
    hasReliableChatUsage(usage) &&
    usage.errorMessage === undefined &&
    (usage.statusCode === undefined || usage.statusCode < 400)
  );
}

function readChatBillingAttemptIndex(response: Response) {
  const value = response.headers.get("x-gateway-billing-attempt-index");
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function createChatBillingTerms(input: {
  apiKeyId: string;
  authorizedPlatformChargeMicroUsd: number;
  gatewayRequestId: string;
  generationId: string;
  model: GatewayModel;
  provider: GatewayModel["provider"];
  surface?: "chat" | "responses";
  userId: string;
  workspaceId: string | null;
}) {
  return captureUsageBillingTerms({
    authorizedPlatformChargeMicroUsd: input.authorizedPlatformChargeMicroUsd,
    fundingSource: { kind: "platform", provider: input.provider },
    identity: {
      apiKeyId: input.apiKeyId,
      gatewayRequestId: input.gatewayRequestId,
      generationId: input.generationId,
      surface: input.surface ?? "chat",
      userId: input.userId,
      workspaceId: input.workspaceId,
    },
    price: {
      id: [
        "runtime",
        input.provider,
        input.model.id,
        input.model.pricing.inputPerMillionUsd,
        input.model.pricing.outputPerMillionUsd,
      ].join(":"),
      modelId: input.model.id,
      platformChargePricing: { ...input.model.pricing },
      provider: input.provider,
      upstreamPricing: { ...input.model.pricing },
    },
  });
}

export type PreparedChatBillingAttempt = {
  attemptId: string;
  dispatchState: "prepared" | "dispatched" | "finalized_zero_cost" | "unknown";
  terms: UsageBillingTerms;
};

export type PreparedChatTokenAttempt = {
  dispatchState: "prepared" | "dispatched" | "settled_zero_cost" | "unknown";
  requestId: string;
};

export function createChatTokenReservationId(
  gatewayRequestId: string,
  attemptIndex: number,
) {
  if (!Number.isSafeInteger(attemptIndex) || attemptIndex < 0) {
    throw new TypeError("attemptIndex must be a non-negative safe integer.");
  }
  return `chat:${gatewayRequestId}:${attemptIndex}`;
}

export async function authorizeManagedProviderChannelFallback(
  input: {
    authorization: {
      billingAttemptIndex: number;
      channelId: string;
    };
    failedResponse: Response;
    preparedPlatformAttempts: Map<number, PreparedChatBillingAttempt>;
    tokenAttemptReservations: Map<number, PreparedChatTokenAttempt>;
  },
  dependencies: {
    finalize: typeof finalizeManagedProviderChannelRetryableFailure;
    mayRetry: typeof mayRetryManagedProviderChannel;
  } = {
    finalize: finalizeManagedProviderChannelRetryableFailure,
    mayRetry: mayRetryManagedProviderChannel,
  },
) {
  const { billingAttemptIndex, channelId } = input.authorization;
  const platformAttempt = input.preparedPlatformAttempts.get(billingAttemptIndex);
  const tokenAttempt = input.tokenAttemptReservations.get(billingAttemptIndex);
  if (
    !Number.isSafeInteger(billingAttemptIndex) ||
    billingAttemptIndex < 0 ||
    !platformAttempt ||
    !tokenAttempt ||
    platformAttempt.dispatchState !== "dispatched" ||
    tokenAttempt.dispatchState !== "dispatched"
  ) {
    return false;
  }

  const evidence = consumeProviderChannelAttemptAccountingEvidence(
    input.failedResponse,
    channelId,
  );
  if (!evidence) return false;

  const expectedIdentity = {
    attemptId: platformAttempt.attemptId,
    channelId,
    requestId: platformAttempt.terms.identity.gatewayRequestId,
  };

  try {
    const receipt = await dependencies.finalize({
      attemptId: expectedIdentity.attemptId,
      attemptIndex: billingAttemptIndex,
      channelId,
      providerRequestId: evidence.providerRequestId ?? null,
      requestId: expectedIdentity.requestId,
      tokenReservationId: tokenAttempt.requestId,
    });
    if (!dependencies.mayRetry({ expectedIdentity, previousAttemptReceipt: receipt })) {
      platformAttempt.dispatchState = "unknown";
      tokenAttempt.dispatchState = "unknown";
      return false;
    }
  } catch {
    platformAttempt.dispatchState = "unknown";
    tokenAttempt.dispatchState = "unknown";
    return false;
  }

  platformAttempt.dispatchState = "finalized_zero_cost";
  tokenAttempt.dispatchState = "settled_zero_cost";
  return true;
}

export async function closePreparedChatTokenReservationsOnError(
  attempts: Map<number, PreparedChatTokenAttempt>,
  finalize: (input: {
    outcome: Parameters<typeof finalizeApiKeyTokenReservation>[0]["outcome"];
    requestId: string;
  }) => Promise<unknown> = finalizeApiKeyTokenReservation,
) {
  const entries = [...attempts.values()];
  attempts.clear();
  await Promise.all(
    entries
      .filter((attempt) => attempt.dispatchState !== "settled_zero_cost")
      .map((attempt) =>
      finalize({
        outcome:
          attempt.dispatchState === "prepared"
            ? { dispatched: false, kind: "failed" }
            : { dispatched: true, kind: "unknown" },
        requestId: attempt.requestId,
      }),
    ),
  );
}

async function finalizeChatTokenReservation(
  attempt: PreparedChatTokenAttempt,
  outcome: Parameters<typeof finalizeApiKeyTokenReservation>[0]["outcome"],
  generationId: string,
) {
  await finalizeApiKeyTokenReservation({
    outcome,
    requestId: attempt.requestId,
  }).catch((error) => {
    console.error("Chat token reservation requires reconciliation", {
      generationId,
      message: error instanceof Error ? error.message : "unknown error",
    });
  });
}

export async function closePreparedChatReservationsOnError(
  attempts: Map<number, PreparedChatBillingAttempt>,
  operations: {
    holdPending: (requestId: string) => Promise<unknown>;
    release: (input: {
      attemptIndex: number;
      terms: UsageBillingTerms;
    }) => Promise<unknown>;
  } = {
    holdPending: (requestId) =>
      markInferenceBillingPendingReconciliation({ requestId }),
    release: releasePlatformBillingReservation,
  },
) {
  const allEntries = [...attempts];
  const entries = allEntries.filter(
    ([, attempt]) => attempt.dispatchState !== "finalized_zero_cost",
  );
  attempts.clear();
  const closing = entries.pop();
  if (!closing) {
    const finalized = allEntries.find(
      ([, attempt]) => attempt.dispatchState === "finalized_zero_cost",
    );
    if (!finalized) return "none" as const;
    await operations.holdPending(finalized[1].terms.identity.gatewayRequestId);
    return "held" as const;
  }

  if (
    entries.some(([, attempt]) => attempt.dispatchState !== "prepared") ||
    closing[1].dispatchState !== "prepared"
  ) {
    await operations.holdPending(closing[1].terms.identity.gatewayRequestId);
    return "held" as const;
  }

  await operations.release({
    attemptIndex: closing[0],
    terms: closing[1].terms,
  });
  return "released" as const;
}

export function createChatIdempotencyConflictResponse() {
  return openAIError(
    "A chat request with this Idempotency-Key is already in progress or complete.",
    409,
    "idempotency_conflict",
    "invalid_request_error",
  );
}

export type RouterStrategy = "auto" | "direct" | "fallback";

export type RouterPolicyMetadata = {
  allow_fallbacks: boolean | null;
  data_collection: string | null;
  ignore: Array<string>;
  max_price: Record<string, string | number> | null;
  only: Array<string>;
  order: Array<string>;
  quantizations: Array<string>;
  require_parameters: boolean;
  sort: string | null;
  zdr: boolean;
};

export type RouterExplanation = {
  strategy: RouterStrategy;
  summary: string;
};

function readExperimentalRouterMetadataEnabled(request: Request) {
  return (
    request.headers.get("X-OpenRouter-Metadata")?.trim().toLowerCase() ===
      "enabled" ||
    request.headers
      .get("X-OpenRouter-Experimental-Metadata")
      ?.trim()
      .toLowerCase() === "enabled"
  );
}

export function createOpenRouterMetadata(input: {
  generationId: string;
  model: GatewayModel;
  provider?: RouterPolicyMetadata;
  requestedModel: string;
  response: Response;
  transformsApplied?: Array<string>;
}): OpenRouterResponseMetadata {
  const provider = readGatewayProvider(input.response) ?? input.model.provider;
  const upstreamModel =
    input.response.headers.get("x-gateway-upstream-model") ?? input.model.id;
  const routeCount = readPositiveInteger(
    input.response.headers.get("x-gateway-route-count"),
  );
  const routeIndex = readNonNegativeInteger(
    input.response.headers.get("x-gateway-route-index"),
  );
  const attempt = routeIndex + 1;
  const routeCountForMetadata = Math.max(routeCount, 1);
  const explanation = createRouterExplanation({
    requestedModel: input.requestedModel,
    routeCount: routeCountForMetadata,
    selectedProvider: provider,
  });
  const routeTrace = readRouteTrace(
    input.response.headers.get("x-gateway-route-trace"),
  );
  const latencyMs = readOptionalNonNegativeInteger(
    input.response.headers.get("x-gateway-route-latency-ms"),
  );
  const throughputTokensPerSecond = readOptionalNonNegativeNumber(
    input.response.headers.get("x-gateway-route-throughput-tps"),
  );
  const uptimeLast30m = readOptionalNonNegativeNumber(
    input.response.headers.get("x-gateway-route-uptime-30m"),
  );
  const attempts = readRouteAttempts(
    input.response.headers.get("x-gateway-route-attempts"),
  );
  const filteredRoutes = readFilteredRoutes(
    input.response.headers.get("x-gateway-filtered-routes"),
  );

  return {
    attempt,
    attempts:
      attempts.length > 0
        ? attempts
        : [
            {
              model: upstreamModel,
              provider,
              reason: readRouteAttemptReason(input.response.status),
              status: input.response.status,
            },
          ],
    endpoints: {
      available:
        routeTrace.length > 0
          ? routeTrace.map((route, index) => ({
              latency_ms: index === routeIndex ? latencyMs : null,
              model: route.model,
              provider: route.provider,
              route_index: index,
              selected: index === routeIndex,
              throughput_tokens_per_second:
                index === routeIndex ? throughputTokensPerSecond : null,
              uptime_last_30m: index === routeIndex ? uptimeLast30m : null,
            }))
          : [
              {
                latency_ms: latencyMs,
                model: upstreamModel,
                provider,
                route_index: routeIndex,
                selected: true,
                throughput_tokens_per_second: throughputTokensPerSecond,
                uptime_last_30m: uptimeLast30m,
              },
            ],
      total: routeCountForMetadata,
    },
    filtered_routes: filteredRoutes,
    generation_id: input.generationId,
    byok_credential_id: input.response.headers.get(
      "x-gateway-byok-credential-id",
    ),
    is_byok: input.response.headers.get("x-gateway-byok") === "true",
    region: null,
    requested: input.requestedModel,
    routing_policy: input.provider ?? emptyRouterPolicyMetadata(),
    strategy: explanation.strategy,
    summary: explanation.summary,
    transforms: input.transformsApplied ?? [],
  };
}

export function createRouterExplanation(input: {
  requestedModel?: string | null;
  routeCount: number;
  selectedProvider?: string | null;
}): RouterExplanation {
  const availableRoutes = normalizeRouteCount(input.routeCount);
  const selectedProvider = input.selectedProvider ?? "none";

  // Keep wording stable across OpenRouter metadata, Dashboard simulation, and
  // generated-client schemas. The routing-policy module still owns ordering.
  return {
    strategy:
      input.requestedModel === "auto"
        ? "auto"
        : availableRoutes > 1
          ? "fallback"
          : "direct",
    summary: `available=${availableRoutes}, selected=${selectedProvider}`,
  };
}

function emptyRouterPolicyMetadata(): RouterPolicyMetadata {
  return {
    allow_fallbacks: null,
    data_collection: null,
    ignore: [],
    max_price: null,
    only: [],
    order: [],
    quantizations: [],
    require_parameters: false,
    sort: null,
    zdr: false,
  };
}

export function readProviderPolicyForMetadata(
  input: unknown,
): RouterPolicyMetadata {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return emptyRouterPolicyMetadata();
  }

  const provider = input as Record<string, unknown>;

  // The metadata intentionally captures only routing controls. Request content,
  // credentials, app headers, and arbitrary provider extensions stay out of the
  // payload so this remains safe to expose beside generation accounting.
  return {
    allow_fallbacks:
      typeof provider.allow_fallbacks === "boolean"
        ? provider.allow_fallbacks
        : null,
    data_collection:
      typeof provider.data_collection === "string"
        ? provider.data_collection
        : null,
    ignore: readStringArrayPolicy(provider.ignore),
    max_price: readMaxPricePolicyForMetadata(provider.max_price),
    only: readStringArrayPolicy(provider.only),
    order: readStringArrayPolicy(provider.order),
    quantizations: readStringArrayPolicy(provider.quantizations),
    require_parameters: provider.require_parameters === true,
    sort: readSortPolicyForMetadata(provider.sort),
    zdr: provider.zdr === true,
  };
}

function readMaxPricePolicyForMetadata(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return null;
  }

  const result: Record<string, string | number> = {};

  for (const [key, value] of Object.entries(input)) {
    if (typeof value === "string" || typeof value === "number") {
      result[key] = value;
    }
  }

  return Object.keys(result).length > 0 ? result : null;
}

function readSortPolicyForMetadata(input: unknown) {
  if (typeof input === "string") {
    return input;
  }

  if (input && typeof input === "object" && !Array.isArray(input)) {
    const by = (input as Record<string, unknown>).by;
    return typeof by === "string" ? by : null;
  }

  return null;
}

function readStringArrayPolicy(input: unknown) {
  return Array.isArray(input)
    ? input.filter((item): item is string => typeof item === "string")
    : [];
}

function normalizeRouteCount(input: number) {
  return Number.isFinite(input) && input > 0 ? Math.floor(input) : 0;
}

function readRouteTrace(input: string | null) {
  return (
    input
      ?.split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .flatMap((item) => {
        const separatorIndex = item.indexOf(":");

        if (separatorIndex <= 0) {
          return [];
        }

        const provider = item.slice(0, separatorIndex);
        const model = item.slice(separatorIndex + 1);

        return provider && model ? [{ model, provider }] : [];
      }) ?? []
  );
}

function readRouteAttempts(input: string | null) {
  return parseGenerationRouteAttempts(input).map(
    ({ model, provider, reason, status }) => ({
      model,
      provider,
      reason,
      status,
    }),
  );
}

export function canonicalizeChatRouteAttempts(input: string | null) {
  const attempts = parseGenerationRouteAttempts(input);

  return attempts.length > 0 ? JSON.stringify(attempts) : null;
}

function readFilteredRoutes(input: string | null) {
  if (!input) {
    return [];
  }

  try {
    const parsed = JSON.parse(input) as unknown;

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return [];
      }

      const record = item as Record<string, unknown>;
      const model = typeof record.model === "string" ? record.model : null;
      const provider =
        typeof record.provider === "string" ? record.provider : null;
      const reasons = Array.isArray(record.reasons)
        ? record.reasons.filter(
            (reason): reason is string => typeof reason === "string",
          )
        : [];

      return model && provider ? [{ model, provider, reasons }] : [];
    });
  } catch {
    return [];
  }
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

function applySpendLimitHeaders(
  response: Response,
  spendLimit: ApiKeySpendLimit | null,
) {
  if (!spendLimit) {
    return;
  }

  if (spendLimit.budgetMicroUsd !== null) {
    response.headers.set(
      "x-key-monthly-budget-micro-usd",
      String(spendLimit.budgetMicroUsd),
    );
    response.headers.set(
      "x-key-monthly-budget-remaining-micro-usd",
      String(spendLimit.remainingMicroUsd ?? 0),
    );
  }
}

function applyWorkspaceSpendLimitHeaders(
  response: Response,
  spendLimit: WorkspaceSpendLimit | null,
) {
  if (!spendLimit?.budgetMicroUsd) {
    return;
  }

  response.headers.set("x-workspace-id", spendLimit.workspaceId ?? "");
  response.headers.set(
    "x-workspace-budget-interval",
    spendLimit.resetInterval ?? "configured",
  );
  response.headers.set(
    "x-workspace-budget-micro-usd",
    String(spendLimit.budgetMicroUsd),
  );
  response.headers.set(
    "x-workspace-budget-remaining-micro-usd",
    String(spendLimit.remainingMicroUsd ?? 0),
  );
  if (spendLimit.resetInterval === "monthly") {
    response.headers.set(
      "x-workspace-monthly-budget-micro-usd",
      String(spendLimit.budgetMicroUsd),
    );
    response.headers.set(
      "x-workspace-monthly-budget-remaining-micro-usd",
      String(spendLimit.remainingMicroUsd ?? 0),
    );
  }
}

// Extract plain user/system text from an OpenAI-compatible chat request so the
// content guardrail can match blocked keywords. Handles both string content and
// the structured `[{ type: 'text', text }]` content-part form. Returns at most
// a bounded slice so a hostile payload cannot drive unbounded regex work.
const MAX_GUARDRAIL_INPUT_CHARS = 200_000;
export function readChatGuardrailInputText(
  body: Record<string, unknown>,
): string {
  const messages = body.messages;
  if (!Array.isArray(messages)) {
    return "";
  }
  const parts: Array<string> = [];
  for (const message of messages) {
    if (!message || typeof message !== "object" || Array.isArray(message)) {
      continue;
    }
    const content = (message as Record<string, unknown>).content;
    if (typeof content === "string") {
      parts.push(content);
    } else if (Array.isArray(content)) {
      for (const segment of content) {
        if (
          segment &&
          typeof segment === "object" &&
          !Array.isArray(segment) &&
          typeof (segment as Record<string, unknown>).text === "string"
        ) {
          parts.push((segment as Record<string, unknown>).text as string);
        }
      }
    }
  }
  return parts.join("\n").slice(0, MAX_GUARDRAIL_INPUT_CHARS);
}

function readChatGuardrailRedactableTexts(
  body: Record<string, unknown>,
): Array<string> {
  const messages = body.messages;
  if (!Array.isArray(messages)) return [];

  const texts: Array<string> = [];
  for (const message of messages) {
    if (!isRedactableChatMessage(message)) continue;
    const content = message.content;
    if (typeof content === "string") {
      texts.push(content);
      continue;
    }
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (isRedactableChatTextPart(part)) texts.push(part.text);
    }
  }
  return texts;
}

function replaceChatGuardrailRedactableTexts(
  body: Record<string, unknown>,
  replacements: ReadonlyArray<string>,
): Record<string, unknown> {
  const messages = body.messages;
  if (!Array.isArray(messages)) return body;

  let replacementIndex = 0;
  const nextMessages = messages.map((message) => {
    if (!isRedactableChatMessage(message)) return message;
    if (typeof message.content === "string") {
      const content = replacements[replacementIndex++] ?? "[REDACTED]";
      return { ...message, content };
    }
    if (!Array.isArray(message.content)) return message;
    const content = message.content.map((part) => {
      if (!isRedactableChatTextPart(part)) return part;
      const text = replacements[replacementIndex++] ?? "[REDACTED]";
      return { ...part, text };
    });
    return { ...message, content };
  });

  return { ...body, messages: nextMessages };
}

function isRedactableChatMessage(
  value: unknown,
): value is Record<string, unknown> & { role: string } {
  if (!isRecord(value) || typeof value.role !== "string") return false;
  return ["assistant", "system", "user"].includes(value.role);
}

function isRedactableChatTextPart(
  value: unknown,
): value is Record<string, unknown> & { text: string; type: "text" } {
  return isRecord(value) && value.type === "text" && typeof value.text === "string";
}

function createGuardrailRuntimeError(input: {
  code: string;
  guardrailId: string;
  guardrailName: string;
  message: string;
}) {
  const response = openAIError(
    input.message,
    403,
    input.code,
    "permission_error",
  );
  response.headers.set("x-guardrail-id", input.guardrailId);
  response.headers.set("x-guardrail-name", input.guardrailName);
  return response;
}

export async function readUsageFromResponse(
  response: Response,
): Promise<ChatResponseUsage> {
  const contentType = response.headers.get("content-type");

  if (!contentType?.includes("application/json")) {
    return {};
  }

  try {
    const json = (await response.json()) as {
      error?: {
        message?: string;
      };
      usage?: {
        cache_discount_micro_usd?: number;
        completion_tokens?: number;
        cost_details?: {
          cache_discount_micro_usd?: number;
        };
        prompt_tokens?: number;
        prompt_tokens_details?: {
          cache_write_tokens?: number;
          cached_tokens?: number;
        };
        total_tokens?: number;
      };
    };

    const promptTokenDetails = json.usage?.prompt_tokens_details;
    const costDetails = json.usage?.cost_details;

    return {
      cacheDiscountMicroUsd: readTokenCount(
        json.usage?.cache_discount_micro_usd ??
          costDetails?.cache_discount_micro_usd,
      ),
      cachedTokens: readTokenCount(promptTokenDetails?.cached_tokens),
      completionTokens: readTokenCount(json.usage?.completion_tokens),
      errorMessage: response.ok ? undefined : json.error?.message,
      promptTokens: readTokenCount(json.usage?.prompt_tokens),
      cacheWriteTokens: readTokenCount(promptTokenDetails?.cache_write_tokens),
      totalTokens: readTokenCount(json.usage?.total_tokens),
    };
  } catch {
    return {};
  }
}

function readGatewayProvider(response: Response) {
  return response.headers.get("x-gateway-provider") ?? undefined;
}

function readByokCredentialId(response: Response) {
  return response.headers.get("x-gateway-byok-credential-id");
}

function readResponseCacheSourceId(response: Response) {
  return response.headers.get("x-gateway-response-cache-source-id");
}

async function readFinishReason(response: Response) {
  if (!response.headers.get("content-type")?.includes("application/json")) {
    return null;
  }

  try {
    const json = (await response.json()) as {
      choices?: Array<{ finish_reason?: unknown }>;
    };
    const finishReason = json.choices?.[0]?.finish_reason;
    return typeof finishReason === "string" ? finishReason : null;
  } catch {
    return null;
  }
}

function readProviderRequestId(response: Response) {
  return (
    response.headers.get("x-request-id") ??
    response.headers.get("request-id") ??
    response.headers.get("anthropic-request-id") ??
    undefined
  );
}

function readTokenCount(input: unknown) {
  return typeof input === "number" &&
    Number.isSafeInteger(input) &&
    input >= 0
    ? input
    : undefined;
}

function readRequestedMaxTokens(body: Record<string, unknown>) {
  const maxTokens = body.max_completion_tokens ?? body.max_tokens;
  return typeof maxTokens === "number" ? maxTokens : 1024;
}

function withChatOutputTokenLimit(body: Record<string, unknown>): Record<string, unknown> {
  // Authorize the exact output bound sent upstream. Remove nullable/duplicate
  // aliases so providers cannot choose a different bound from our estimator.
  const { max_tokens: maxTokens, max_completion_tokens: maxCompletionTokens, ...rest } = body;
  return typeof maxCompletionTokens === "number"
    ? { ...rest, max_completion_tokens: maxCompletionTokens }
    : { ...rest, max_tokens: typeof maxTokens === "number" ? maxTokens : 1024 };
}

function readRequestedModelSlug(body: Record<string, unknown>) {
  if (Array.isArray(body.models)) {
    const models = body.models.filter(
      (model): model is string =>
        typeof model === "string" && model.trim().length > 0,
    );

    if (models.length > 0) {
      return models.join(",");
    }
  }

  return typeof body.model === "string" && body.model.trim()
    ? body.model.trim()
    : "unknown";
}

export function readOpenRouterObservability(
  body: Record<string, unknown>,
  request: Request,
) {
  const metadata = isRecord(body.metadata) ? body.metadata : {};
  const trace = isRecord(body.trace) ? body.trace : {};

  // OpenRouter clients can provide observability context in either top-level
  // fields or `metadata`. Keep only compact identifiers/names in usage_event;
  // prompt bodies and arbitrary metadata values stay out of the billing ledger.
  return {
    generationName:
      readShortString(trace.generation_name) ??
      readShortString(metadata.generation_name),
    parentSpanId:
      readShortString(trace.parent_span_id) ??
      readShortString(metadata.parent_span_id),
    sessionId:
      readShortString(body.session_id) ??
      readShortString(trace.session_id) ??
      readShortString(request.headers.get("X-Session-Id")) ??
      readShortString(metadata.session_id),
    spanName:
      readShortString(trace.span_name) ?? readShortString(metadata.span_name),
    traceId:
      readShortString(body.trace) ??
      readShortString(trace.trace_id) ??
      readShortString(metadata.trace_id) ??
      readShortString(request.headers.get("Langfuse-Trace-Id")),
    traceName:
      readShortString(trace.trace_name) ?? readShortString(metadata.trace_name),
  };
}

function readShortString(input: unknown) {
  if (typeof input !== "string") {
    return null;
  }

  const value = input.trim();

  return value.length > 0 ? value.slice(0, 200) : null;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return Boolean(input) && typeof input === "object" && !Array.isArray(input);
}

async function readRequestedModels(
  body: Record<string, unknown>,
  context: {
    apiKeyId?: string | null;
    apiKeyHash?: string | null;
    userId: string;
    workspaceId: string | null;
  },
  options: Parameters<
    typeof import("#/lib/ai/runtime-model-catalog.server").listCallableGatewayModels
  >[1] = {},
) {
  const requested = readRequestedModelIds(body);
  const models: Array<GatewayModel> = [];
  const seen = new Set<string>();
  const { listCallableGatewayModels } =
    await import("#/lib/ai/runtime-model-catalog.server");
  const catalog = await listCallableGatewayModels(context, options);

  for (const modelId of requested) {
    const model = findGatewayModelInCatalog(modelId, catalog);

    if (!model || seen.has(model.id)) {
      continue;
    }

    seen.add(model.id);
    models.push(model);
  }

  return models;
}

function estimateMaxRequestedModelCostMicroUsd(input: {
  completionTokens: number;
  models: Array<GatewayModel>;
  promptTokens: number;
}) {
  return Math.max(
    0,
    ...input.models.map((model) =>
      estimateModelCostMicroUsd({
        completionTokens: input.completionTokens,
        model,
        promptTokens: input.promptTokens,
      }),
    ),
  );
}

export function estimateChatAuthorizationPromptTokens(
  body: Record<string, unknown>,
) {
  const serialized = JSON.stringify({
    messages: body.messages,
    response_format: body.response_format,
    tool_choice: body.tool_choice,
    tools: body.tools,
  });
  const bytes = new TextEncoder().encode(serialized).length;
  const multimodalParts = countChatMultimodalParts(body.messages);
  return Math.max(1, bytes + multimodalParts * 16_384);
}

function countChatMultimodalParts(input: unknown): number {
  if (Array.isArray(input)) {
    return input.reduce(
      (total, value) => total + countChatMultimodalParts(value),
      0,
    );
  }
  if (!input || typeof input !== "object") return 0;
  const record = input as Record<string, unknown>;
  const own =
    typeof record.type === "string" &&
    ["file", "image_url", "input_audio", "input_video", "video_url"].includes(
      record.type,
    )
      ? 1
      : 0;
  return (
    own +
    Object.values(record).reduce<number>(
      (total, value) => total + countChatMultimodalParts(value),
      0,
    )
  );
}

async function readSelectedGatewayModel(
  response: Response,
  fallback: GatewayModel,
  context: {
    apiKeyId?: string | null;
    apiKeyHash?: string | null;
    userId: string;
    workspaceId: string | null;
  },
) {
  const selectedModelId = response.headers.get("x-gateway-model");

  if (!selectedModelId) {
    return fallback;
  }

  const { findCallableGatewayModel } =
    await import("#/lib/ai/runtime-model-catalog.server");
  return (await findCallableGatewayModel(selectedModelId, context)) ?? fallback;
}

function readPositiveInteger(input: string | null) {
  const value = Number.parseInt(input ?? "", 10);

  return Number.isFinite(value) && value > 0 ? value : 1;
}

function readNonNegativeInteger(input: string | null) {
  const value = Number.parseInt(input ?? "", 10);

  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function readOptionalNonNegativeInteger(input: string | null) {
  const value = Number.parseInt(input ?? "", 10);

  return Number.isFinite(value) && value >= 0 ? value : null;
}

function readOptionalNonNegativeNumber(input: string | null) {
  const value = Number(input);

  return Number.isFinite(value) && value >= 0 ? value : null;
}
import { createHash, randomUUID } from "node:crypto";
