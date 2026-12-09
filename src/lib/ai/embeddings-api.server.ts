import { InferenceAdmissionLimitError, createInferenceAdmissionErrorResponse } from "#/lib/inference-admission.server";
import { createHash, randomUUID } from "node:crypto";

import { estimateModelCostMicroUsd, type GatewayModel } from "#/lib/ai/models";
import {
  calculateEmbeddingCosts,
  executeEmbeddingForModel,
  findCallableEmbeddingModel,
  supportsEmbeddingModel,
  validateEmbeddingParameters,
  validateEmbeddingRequest,
} from "#/lib/ai/embedding-runtime.server";
import { createGenerationRouteAttempts } from "#/lib/generation-route-attempts";
import { readAppAttributionFromRequest } from "#/lib/gateway-core/app-attribution";
import {
  finalizeInferenceBillingRequest,
  InferenceBillingReplayConflictError,
  markInferenceBillingAttemptDispatched,
  markInferenceBillingPendingReconciliation,
} from "#/lib/inference-billing/non-streaming-persistence.server";
import {
  captureUsageBillingTerms,
  type UsageBillingTerms,
} from "#/lib/inference-billing/usage-billing-terms";
import {
  EmbeddingCreditReservationConflictError,
  InsufficientEmbeddingCreditsError,
  prepareEmbeddingPlatformBillingReservation,
  requireNewEmbeddingReservation,
  releaseEmbeddingPlatformBillingReservation,
  settleEmbeddingPlatformCredits,
} from "#/lib/inference-billing/embedding-credit-reservation.server";
import {
  authenticateInferenceApiRequest,
  openAIError,
} from "#/lib/openai-compatible";
import {
  ApiKeyNoLongerAuthorizedError,
  ApiKeyTokenLimitExceededError,
  ApiKeyTokenReservationConflictError,
  applyApiKeyTokenLimitHeaders,
  finalizeApiKeyTokenReservation,
  markApiKeyTokenReservationDispatched,
  reserveApiKeyTokens,
} from "#/lib/api-key-token-limit.server";
import type {
  ApiKeyRateLimit,
  ApiKeySpendLimit,
  LogUsageEventInput,
  UsageQuota,
  WorkspaceSpendLimit,
} from "#/lib/usage.server";

export async function handleEmbeddingsApiPost(request: Request) {
  const startedAt = Date.now();
  const appAttribution = readAppAttributionFromRequest(request);
  const authResult = await authenticateInferenceApiRequest(request);

  if (authResult instanceof Response) {
    return authResult;
  }

  let billingIdentity: {
    gatewayRequestId: string;
    generationId: string;
  };
  const idempotencyKey = request.headers.get("idempotency-key");
  try {
    billingIdentity =
      idempotencyKey !== null
        ? deriveEmbeddingBillingIdentity({
            apiKeyId: authResult.apiKeyId,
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
  const { gatewayRequestId, generationId } = billingIdentity;

  const parsed = await readEmbeddingRequestBody(request);

  if (parsed instanceof Response) {
    return parsed;
  }

  const runtimeContext = {
    apiKeyHash: authResult.apiKeyHash,
    userId: authResult.userId,
    workspaceId: authResult.workspaceId,
  };
  const model = await findCallableEmbeddingModel(parsed.model, runtimeContext);

  if (!supportsOpenAIEmbeddingModel(model)) {
    return openAIError(
      "The requested embedding model is not available.",
      400,
      "model_not_found",
      "invalid_request_error",
      "model",
    );
  }

  if (
    authResult.allowedModels.length > 0 &&
    !authResult.allowedModels.includes(model.id)
  ) {
    return openAIError(
      "This API key is not allowed to use the requested model.",
      403,
      "model_not_allowed",
      "permission_error",
      "model",
    );
  }

  const parameterError = validateEmbeddingParameters(parsed.body, model);
  if (parameterError) return parameterError;

  let providerBody = parsed.body;
  let guardrailFlagCount = 0;
  let guardrailRedactionCount = 0;
  const guardrailTexts = readEmbeddingGuardrailTexts(parsed.body.input);
  if (guardrailTexts.length > 0) {
    const guardrailInputText = joinEmbeddingGuardrailTexts(guardrailTexts);
    if (guardrailInputText === null) {
      return logEmbeddingGuardrailRejection({
        apiKeyId: authResult.apiKeyId,
        apiKeyName: authResult.apiKeyName,
        appCategories: appAttribution.appCategories,
        appTitle: appAttribution.appTitle,
        appUrl: appAttribution.appUrl,
        model,
        startedAt,
        userId: authResult.userId,
        workspaceId: authResult.workspaceId,
      });
    }
    try {
      const {
        countOpenRouterGuardrailFlagsForRequest,
        evaluateOpenRouterGuardrailContentForRequest,
        redactOpenRouterGuardrailContentForRequest,
      } = await import("#/lib/guardrails.server");
      const contentDecision =
        await evaluateOpenRouterGuardrailContentForRequest({
          apiKeyHash: authResult.apiKeyHash,
          inputText: guardrailInputText,
          userId: authResult.userId,
        });
      if (contentDecision) {
        return logEmbeddingGuardrailRejection({
          apiKeyId: authResult.apiKeyId,
          apiKeyName: authResult.apiKeyName,
          appCategories: appAttribution.appCategories,
          appTitle: appAttribution.appTitle,
          appUrl: appAttribution.appUrl,
          model,
          startedAt,
          userId: authResult.userId,
          workspaceId: authResult.workspaceId,
        });
      }

      guardrailFlagCount = await countOpenRouterGuardrailFlagsForRequest({
        apiKeyHash: authResult.apiKeyHash,
        inputText: guardrailInputText,
        userId: authResult.userId,
      });
      if (!isValidEmbeddingGuardrailAuditCount(guardrailFlagCount)) {
        return logEmbeddingGuardrailRejection({
          apiKeyId: authResult.apiKeyId,
          apiKeyName: authResult.apiKeyName,
          appCategories: appAttribution.appCategories,
          appTitle: appAttribution.appTitle,
          appUrl: appAttribution.appUrl,
          model,
          startedAt,
          userId: authResult.userId,
          workspaceId: authResult.workspaceId,
        });
      }
      const redaction = await redactOpenRouterGuardrailContentForRequest({
        apiKeyHash: authResult.apiKeyHash,
        inputTexts: guardrailTexts,
        userId: authResult.userId,
      });
      if (!isValidEmbeddingGuardrailRedaction(redaction, guardrailTexts)) {
        return logEmbeddingGuardrailRejection({
          apiKeyId: authResult.apiKeyId,
          apiKeyName: authResult.apiKeyName,
          appCategories: appAttribution.appCategories,
          appTitle: appAttribution.appTitle,
          appUrl: appAttribution.appUrl,
          model,
          startedAt,
          userId: authResult.userId,
          workspaceId: authResult.workspaceId,
        });
      }
      guardrailRedactionCount = redaction.redactionCount;
      if (redaction.changed) {
        providerBody = replaceEmbeddingGuardrailTexts(
          parsed.body,
          redaction.texts,
        );
      }
    } catch {
      return logEmbeddingGuardrailRejection({
        apiKeyId: authResult.apiKeyId,
        apiKeyName: authResult.apiKeyName,
        appCategories: appAttribution.appCategories,
        appTitle: appAttribution.appTitle,
        appUrl: appAttribution.appUrl,
        model,
        startedAt,
        userId: authResult.userId,
        workspaceId: authResult.workspaceId,
      });
    }
  }

  const controls = await readEmbeddingControls({
    apiKeyId: authResult.apiKeyId,
    apiKeyName: authResult.apiKeyName,
    appCategories: appAttribution.appCategories,
    appTitle: appAttribution.appTitle,
    appUrl: appAttribution.appUrl,
    budgetResetInterval: authResult.budgetResetInterval,
    estimatedPromptTokens: estimateEmbeddingPromptTokens(parsed.input),
    model,
    monthlyBudgetMicroUsd: authResult.monthlyBudgetMicroUsd,
    includeByokUsageInLimits: authResult.includeByokUsageInLimits,
    requestsPerMinute: authResult.requestsPerMinute,
    startedAt,
    userId: authResult.userId,
    workspaceId: authResult.workspaceId,
  });

  if (controls instanceof Response) {
    return controls;
  }

  const tokenReservationPrefix = `embeddings:${gatewayRequestId}`;
  const preparedPlatformAttempts = new Map<number, UsageBillingTerms>();
  const platformDispatchStartedAttempts = new Set<number>();
  const tokenAttemptReservations = new Map<
    number,
    { dispatched: boolean; requestId: string }
  >();

  let upstreamResult: Awaited<ReturnType<typeof executeEmbeddingForModel>>;
  try {
    upstreamResult = await runEmbeddingBillingOperation(
      () =>
        executeEmbeddingForModel({
          beforeAttempt: async ({ attemptIndex, credential }) => {
            const tokenReservationId = `${tokenReservationPrefix}:${attemptIndex}`;
            const tokenReservation = await reserveApiKeyTokens({
              admissionId: gatewayRequestId, generationId, modelId: model.id,
              estimatedCostMicroUsd: estimateModelCostMicroUsd({model, promptTokens: estimateEmbeddingAuthorizationTokens(parsed.input)}),
              apiKeyId: authResult.apiKeyId,
              estimatedTokens: estimateEmbeddingAuthorizationTokens(
                parsed.input,
              ),
              includeByokUsageInLimits: authResult.includeByokUsageInLimits,
              isByok: Boolean(credential),
              requestId: tokenReservationId,
            });
            if (!tokenReservation.created) {
              throw new InferenceBillingReplayConflictError();
            }
            tokenAttemptReservations.set(attemptIndex, {
              dispatched: false,
              requestId: tokenReservationId,
            });
            // This first persistence slice is deliberately restricted to platform-
            // funded Embeddings. BYOK provider cost needs its own customer-charge
            // column before it can share the settlement path safely.
            if (credential) {
              const tokenAttempt = tokenAttemptReservations.get(attemptIndex);
              await markApiKeyTokenReservationDispatched({
                apiKeyId: authResult.apiKeyId,
                requestId: tokenReservationId,
              });
              if (tokenAttempt) tokenAttempt.dispatched = true;
              return;
            }
            const terms = createEmbeddingBillingTerms({
              apiKeyId: authResult.apiKeyId,
              authorizedPlatformChargeMicroUsd: estimateModelCostMicroUsd({
                model,
                promptTokens: estimateEmbeddingAuthorizationTokens(
                  parsed.input,
                ),
              }),
              gatewayRequestId,
              generationId,
              model,
              userId: authResult.userId,
              workspaceId: authResult.workspaceId,
            });
            const prepared = await prepareEmbeddingPlatformBillingReservation({
              attemptIndex,
              endpointRef: `${model.provider}:embeddings`,
              terms,
              upstreamModelId: model.upstreamModel,
            });
            requireNewEmbeddingReservation(prepared.reservationCreated);
            preparedPlatformAttempts.set(attemptIndex, terms);
            platformDispatchStartedAttempts.add(attemptIndex);
            await markInferenceBillingAttemptDispatched({
              attemptIndex,
              requestId: gatewayRequestId,
            });
            await markApiKeyTokenReservationDispatched({
              apiKeyId: authResult.apiKeyId,
              requestId: tokenReservationId,
            });
            const tokenAttempt = tokenAttemptReservations.get(attemptIndex);
            if (tokenAttempt) tokenAttempt.dispatched = true;
          },
          body: providerBody,
          model,
          context: runtimeContext,
          signal: request.signal,
        }),
      {
        generationId,
        hasPlatformAttempts: () => preparedPlatformAttempts.size > 0,
        requestId: gatewayRequestId,
      },
      markInferenceBillingPendingReconciliation,
      async () => {
        const releases = await Promise.allSettled(
          [...preparedPlatformAttempts.entries()]
            .filter(
              ([attemptIndex]) =>
                shouldReleaseEmbeddingPlatformReservation({
                  dispatchStarted:
                    platformDispatchStartedAttempts.has(attemptIndex),
                }),
            )
            .map(([attemptIndex, terms]) =>
              releaseEmbeddingPlatformBillingReservation({
                attemptIndex,
                terms,
              }),
            ),
        );
        const releaseError = releases.find(
          (result): result is PromiseRejectedResult =>
            result.status === "rejected",
        )?.reason;
        if (releaseError) throw releaseError;
        if (platformDispatchStartedAttempts.size > 0) {
          await markInferenceBillingPendingReconciliation({
            requestId: gatewayRequestId,
          });
        }
      },
    );
  } catch (error) {
    await Promise.allSettled(
      [...tokenAttemptReservations.values()].map((reservation) =>
        finalizeApiKeyTokenReservation({
          outcome: reservation.dispatched
            ? { dispatched: true, kind: "unknown" }
            : { dispatched: false, kind: "failed" },
          requestId: reservation.requestId,
        }),
      ),
    );
    if (isEmbeddingIdempotencyConflict(error)) {
      return createEmbeddingIdempotencyConflictResponse();
    }
    if (error instanceof InferenceAdmissionLimitError) return createInferenceAdmissionErrorResponse(error);
    if (error instanceof ApiKeyTokenLimitExceededError) {
      const response = openAIError(
        error.message,
        429,
        error.code,
        "rate_limit_error",
      );
      applyApiKeyTokenLimitHeaders(response, error);
      const { applyLimitHeaders } = await import("#/lib/usage.server");
      applyLimitHeaders(response, {
        quota: controls.quota,
        rateLimit: controls.rateLimit,
      });
      applySpendLimitHeaders(response, controls.spendLimit);
      applyWorkspaceSpendLimitHeaders(response, controls.workspaceSpendLimit);
      return response;
    }
    if (error instanceof ApiKeyNoLongerAuthorizedError) {
      return openAIError(
        "API key is no longer authorized.",
        403,
        error.code,
        "authentication_error",
      );
    }
    if (error instanceof InsufficientEmbeddingCreditsError) {
      const response = openAIError(
        "Insufficient credits.",
        402,
        "insufficient_credits",
        "billing_error",
      );
      response.headers.set(
        "x-credits-balance-micro-usd",
        String(error.balanceMicroUsd),
      );
      const { applyLimitHeaders } = await import("#/lib/usage.server");
      applyLimitHeaders(response, {
        quota: controls.quota,
        rateLimit: controls.rateLimit,
      });
      applySpendLimitHeaders(response, controls.spendLimit);
      applyWorkspaceSpendLimitHeaders(response, controls.workspaceSpendLimit);
      return response;
    }
    throw error;
  }
  const byokCredential = upstreamResult.credential;
  let response = normalizeEmbeddingProviderResponse(upstreamResult.response);
  const routeAttempts = createEmbeddingRouteAttempts({
    attempts: upstreamResult.attempts,
    model: model.id,
    provider: model.provider,
  });
  response.headers.set("x-gateway-provider", model.provider);
  response.headers.set(
    "x-gateway-fallback-used",
    String(upstreamResult.attempts.length > 1),
  );
  response.headers.set("x-gateway-route-attempts", routeAttempts);
  response.headers.set("x-gateway-upstream-model", model.upstreamModel);

  if (byokCredential) {
    response.headers.set("x-gateway-byok", "true");
    response.headers.set("x-gateway-byok-credential-id", byokCredential.id);
    response.headers.set(
      "x-gateway-byok-credential-label",
      byokCredential.label,
    );
  }

  const usage = await readEmbeddingUsageFromResponse(response.clone());
  const isByok = Boolean(byokCredential);
  const selectedAttemptIndex = upstreamResult.attempts.length - 1;
  await Promise.allSettled(
    [...tokenAttemptReservations.entries()]
      .filter(([attemptIndex]) => attemptIndex !== selectedAttemptIndex)
      .map(([, reservation]) =>
        finalizeApiKeyTokenReservation({
          outcome: { dispatched: true, kind: "unknown" },
          requestId: reservation.requestId,
        }),
      ),
  );
  const billingTerms = preparedPlatformAttempts.get(selectedAttemptIndex);
  const reservationDisposition = billingTerms
    ? getEmbeddingReservationDisposition({
        dispatched: platformDispatchStartedAttempts.has(selectedAttemptIndex),
        hasReliableUsage: usage.hasReliableUsage,
        responseOk: response.ok,
      })
    : null;
  const hasUnresolvedPlatformFallback = [...preparedPlatformAttempts.keys()].some(
    (attemptIndex) => attemptIndex !== selectedAttemptIndex,
  );
  const selectedTokenReservation =
    tokenAttemptReservations.get(selectedAttemptIndex);
  if (selectedTokenReservation)
    await finalizeApiKeyTokenReservation({
      outcome:
        response.ok && usage.hasReliableUsage
          ? {
              actualTokens: usage.totalTokens,
              dispatched: true,
              kind: "succeeded",
            }
          : { dispatched: true, kind: "unknown" },
      requestId: selectedTokenReservation.requestId,
    }).catch((error) => {
      // The reservation remains open for reconciliation. Never replace a paid
      // provider response with a gateway 5xx because accounting cleanup failed.
      console.error("Embedding token reservation requires reconciliation", {
        generationId,
        message: error instanceof Error ? error.message : "unknown error",
      });
    });
  if (
    hasUnresolvedPlatformFallback ||
    (billingTerms && reservationDisposition === "hold")
  ) {
    await markInferenceBillingPendingReconciliation({
      requestId: gatewayRequestId,
    });
    response.headers.set("x-generation-id", generationId);
    const { applyLimitHeaders } = await import("#/lib/usage.server");
    applyLimitHeaders(response, {
      quota: controls.quota,
      rateLimit: controls.rateLimit,
    });
    applySpendLimitHeaders(response, controls.spendLimit);
    applyWorkspaceSpendLimitHeaders(response, controls.workspaceSpendLimit);
    return response;
  }
  const { upstreamCostMicroUsd, platformChargeMicroUsd } =
    calculateEmbeddingCosts({
      model,
      promptTokens: usage.promptTokens,
      isByok,
    });
  const costMicroUsd = usage.hasReliableUsage ? upstreamCostMicroUsd : null;
  const { logUsageEvent, applyLimitHeaders } =
    await import("#/lib/usage.server");
  const usageInput: LogUsageEventInput = {
    apiKeyId: authResult.apiKeyId,
    apiKeyName: authResult.apiKeyName,
    appCategories: appAttribution.appCategories,
    appTitle: appAttribution.appTitle,
    appUrl: appAttribution.appUrl,
    apiType: "embeddings",
    byokCredentialId: byokCredential?.id,
    completionTokens: 0,
    costMicroUsd,
    errorMessage: usage.errorMessage,
    guardrailFlagCount,
    guardrailRedactionCount,
    id: generationId,
    latencyMs: Date.now() - startedAt,
    model: model.id,
    promptTokens: usage.promptTokens,
    provider: model.provider,
    providerRequestId: readProviderRequestId(response),
    routeAttempts,
    isByok,
    statusCode: response.status,
    streamed: false,
    totalTokens: usage.totalTokens,
    userId: authResult.userId,
    workspaceId: authResult.workspaceId,
  };
  let usageEvent;
  usageEvent = await runEmbeddingBillingOperation(
    async () => {
      if (
        reservationDisposition === "settle" &&
        (platformChargeMicroUsd > 0 || billingTerms) &&
        !isByok
      ) {
        const settlement = billingTerms
          ? await settleEmbeddingPlatformCredits({
              description: `Embedding usage for ${model.id}`,
              terms: billingTerms,
              usage: usageInput,
            })
          : await (
              await import("#/lib/credits.server")
            ).settleNonStreamingUsageBilling({
              amountMicroUsd: platformChargeMicroUsd,
              description: `Embedding usage for ${model.id}`,
              usage: usageInput,
            });
        const settledUsageEvent = settlement.usageEvent;
        response.headers.set(
          "x-credits-balance-micro-usd",
          String(settlement.wallet!.balanceMicroUsd),
        );
        return settledUsageEvent;
      }
      return logUsageEvent(usageInput);
    },
    {
      generationId,
      hasPlatformAttempts: () => preparedPlatformAttempts.size > 0,
      requestId: gatewayRequestId,
    },
  );

  if (billingTerms && reservationDisposition === "settle" && costMicroUsd !== null) {
    try {
      await finalizeInferenceBillingRequest({
        attemptIndex: selectedAttemptIndex,
        platformChargeMicroUsd,
        providerRequestId: readProviderRequestId(response),
        requestId: gatewayRequestId,
        upstreamCostMicroUsd: costMicroUsd,
      });
    } catch (error) {
      await markEmbeddingBillingPendingBestEffort({
        generationId,
        hasPlatformAttempts: true,
        requestId: gatewayRequestId,
      });
      console.error("Embedding billing finalization requires reconciliation", {
        generationId,
        message: error instanceof Error ? error.message : "unknown error",
      });
    }
  }

  response.headers.set("x-generation-id", usageEvent.id);
  if (usage.hasReliableUsage || isByok) {
    response = await attachEmbeddingUsageCost(response, {
      costMicroUsd: platformChargeMicroUsd,
      upstreamCostMicroUsd: costMicroUsd,
      generationId: usageEvent.id,
      modelId: model.id,
    });
  }

  applyLimitHeaders(response, {
    quota: controls.quota,
    rateLimit: controls.rateLimit,
  });
  applySpendLimitHeaders(response, controls.spendLimit);
  applyWorkspaceSpendLimitHeaders(response, controls.workspaceSpendLimit);

  return response;
}

const MAX_EMBEDDING_GUARDRAIL_INPUT_CHARS = 65_536;

function readEmbeddingGuardrailTexts(input: unknown): Array<string> {
  if (typeof input === "string") return [input];
  if (
    Array.isArray(input) &&
    input.every((item): item is string => typeof item === "string")
  ) {
    return [...input];
  }
  return [];
}

function joinEmbeddingGuardrailTexts(texts: ReadonlyArray<string>) {
  let aggregateLength = 0;
  for (const [index, text] of texts.entries()) {
    aggregateLength += text.length + (index === 0 ? 0 : 1);
    if (aggregateLength > MAX_EMBEDDING_GUARDRAIL_INPUT_CHARS) return null;
  }
  return texts.join("\n");
}

function isValidEmbeddingGuardrailRedaction(
  result: unknown,
  originals: ReadonlyArray<string>,
): result is {
  changed: boolean;
  redactionCount: number;
  texts: Array<string>;
} {
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    return false;
  }
  const { changed, redactionCount, texts } = result as Record<string, unknown>;
  if (
    typeof changed !== "boolean" ||
    !isValidEmbeddingGuardrailAuditCount(redactionCount) ||
    !Array.isArray(texts) ||
    texts.length !== originals.length
  ) {
    return false;
  }
  let aggregateLength = 0;
  let textChanged = false;
  for (const [index, text] of texts.entries()) {
    if (typeof text !== "string") return false;
    aggregateLength += text.length + (index === 0 ? 0 : 1);
    if (aggregateLength > MAX_EMBEDDING_GUARDRAIL_INPUT_CHARS) return false;
    if (text !== originals[index]) textChanged = true;
  }
  return (
    changed === textChanged &&
    (changed ? redactionCount > 0 : redactionCount === 0)
  );
}

function isValidEmbeddingGuardrailAuditCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function replaceEmbeddingGuardrailTexts(
  body: Record<string, unknown>,
  texts: ReadonlyArray<string>,
) {
  return {
    ...body,
    input: typeof body.input === "string" ? texts[0] : [...texts],
  };
}

async function logEmbeddingGuardrailRejection(input: {
  apiKeyId: string;
  apiKeyName?: string | null;
  appCategories?: Array<string>;
  appTitle?: string | null;
  appUrl?: string | null;
  model: GatewayModel;
  startedAt: number;
  userId: string;
  workspaceId?: string | null;
}) {
  const response = openAIError(
    "Request blocked by content guardrails.",
    403,
    "guardrail_content_blocked",
    "permission_error",
  );
  const { logUsageRejectionEvent } = await import("#/lib/usage.server");
  const rejectionEvent = await logUsageRejectionEvent({
    apiKeyId: input.apiKeyId,
    apiKeyName: input.apiKeyName,
    appCategories: input.appCategories,
    appTitle: input.appTitle,
    appUrl: input.appUrl,
    apiType: "embeddings",
    errorMessage: "guardrail_content_blocked",
    latencyMs: Date.now() - input.startedAt,
    model: input.model.id,
    provider: input.model.provider,
    statusCode: 403,
    userId: input.userId,
    workspaceId: input.workspaceId,
  });
  response.headers.set("x-generation-id", rejectionEvent.id);
  return response;
}

export function countsEmbeddingAttemptTowardTokenLimit(input: {
  includeByokUsageInLimits: boolean;
  isByok: boolean;
}) {
  return !input.isByok || input.includeByokUsageInLimits;
}

export function createEmbeddingIdempotencyConflictResponse() {
  return openAIError(
    "An embedding request with this Idempotency-Key is already in progress or complete.",
    409,
    "idempotency_conflict",
    "invalid_request_error",
  );
}

export function isEmbeddingIdempotencyConflict(error: unknown) {
  return (
    error instanceof InferenceBillingReplayConflictError ||
    error instanceof ApiKeyTokenReservationConflictError ||
    error instanceof EmbeddingCreditReservationConflictError
  );
}

async function markEmbeddingBillingPendingBestEffort(input: {
  generationId: string;
  hasPlatformAttempts: boolean;
  requestId: string;
}) {
  if (!input.hasPlatformAttempts) return;
  try {
    await markInferenceBillingPendingReconciliation({
      requestId: input.requestId,
    });
  } catch (error) {
    console.error("Embedding billing reconciliation transition failed", {
      generationId: input.generationId,
      message: error instanceof Error ? error.message : "unknown error",
    });
  }
}

export function getEmbeddingReservationDisposition(input: {
  dispatched: boolean;
  hasReliableUsage: boolean;
  responseOk: boolean;
}): "hold" | "release" | "settle" {
  if (!input.dispatched) return "release";
  return input.responseOk && input.hasReliableUsage ? "settle" : "hold";
}

export function shouldReleaseEmbeddingPlatformReservation(input: {
  dispatchStarted: boolean;
}) {
  return !input.dispatchStarted;
}

export async function runEmbeddingBillingOperation<T>(
  operation: () => Promise<T>,
  input: {
    generationId: string;
    hasPlatformAttempts: () => boolean;
    requestId: string;
  },
  markPending = markInferenceBillingPendingReconciliation,
  handlePlatformFailure?: () => Promise<void>,
) {
  try {
    return await operation();
  } catch (error) {
    if (input.hasPlatformAttempts()) {
      try {
        if (handlePlatformFailure) await handlePlatformFailure();
        else await markPending({ requestId: input.requestId });
      } catch (transitionError) {
        console.error("Embedding billing reconciliation transition failed", {
          generationId: input.generationId,
          message:
            transitionError instanceof Error
              ? transitionError.message
              : "unknown error",
        });
      }
    }
    throw error;
  }
}

const idempotencyUuidNamespace = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";

export function deriveEmbeddingBillingIdentity(input: {
  apiKeyId: string;
  idempotencyKey: string;
  userId: string;
  workspaceId: string | null;
}) {
  if (!/^[\x21-\x7e]{1,255}$/.test(input.idempotencyKey)) {
    throw new Error(
      "Idempotency-Key must contain 1 to 255 visible ASCII characters.",
    );
  }
  const scope = JSON.stringify([
    input.userId,
    input.workspaceId,
    input.apiKeyId,
    "embeddings",
    input.idempotencyKey,
  ]);
  return {
    gatewayRequestId: uuidV5(
      `ai-gateway:embeddings:request:v1:${scope}`,
      idempotencyUuidNamespace,
    ),
    generationId: uuidV5(
      `ai-gateway:embeddings:generation:v1:${scope}`,
      idempotencyUuidNamespace,
    ),
  };
}

function uuidV5(name: string, namespace: string) {
  const namespaceBytes = Buffer.from(namespace.replaceAll("-", ""), "hex");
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

export function createEmbeddingRouteAttempts(input: {
  attempts: Array<{
    byok?: boolean;
    errorType?: string;
    latencyMs?: number;
    providerAttempts?: number;
    providerCode?: string;
    retryAfterSeconds?: number;
    serviceTier?: string;
    status: number;
    upstreamId?: string;
  }>;
  model: string;
  provider: string;
}) {
  return JSON.stringify(createGenerationRouteAttempts(input));
}

export function normalizeEmbeddingProviderResponse(response: Response) {
  if (response.status !== 500) {
    return response;
  }

  const headers = new Headers();
  headers.set("content-type", "application/json");
  for (const name of [
    "retry-after",
    "x-provider-attempts",
    "x-provider-error-type",
    "x-request-id",
    "x-upstream-provider",
    "x-upstream-status",
  ]) {
    const value = response.headers.get(name);
    if (value) {
      headers.set(name, value);
    }
  }

  return Response.json(
    {
      error: {
        code: "upstream_error",
        message: "Upstream provider request failed.",
        param: null,
        type: "api_error",
      },
    },
    {
      headers,
      status: 500,
      statusText: response.statusText,
    },
  );
}

export function supportsOpenAIEmbeddingModel(
  model: GatewayModel | null | undefined,
): model is GatewayModel {
  return supportsEmbeddingModel(model);
}

export async function attachEmbeddingUsageCost(
  response: Response,
  input: {
    costMicroUsd: number;
    upstreamCostMicroUsd?: number | null;
    generationId: string;
    modelId: string;
  },
) {
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes("application/json")
  ) {
    return response;
  }

  try {
    const json = (await response.json()) as Record<string, unknown>;
    const usage =
      json.usage && typeof json.usage === "object" && !Array.isArray(json.usage)
        ? (json.usage as Record<string, unknown>)
        : {};

    return Response.json(
      {
        ...json,
        id:
          typeof json.id === "string" && json.id.trim()
            ? json.id
            : input.generationId,
        model: input.modelId,
        upstream_model:
          typeof json.model === "string" && json.model !== input.modelId
            ? json.model
            : undefined,
        usage: {
          ...usage,
          cost: input.costMicroUsd / 1_000_000,
          cost_micro_usd: input.costMicroUsd,
          cost_details: {
            ...readObject(usage.cost_details),
            gateway_cost_micro_usd: input.costMicroUsd,
            ...(input.upstreamCostMicroUsd === undefined
              ? {}
              : {
                  estimated_upstream_cost_micro_usd: input.upstreamCostMicroUsd,
                }),
          },
        },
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

export function stripGatewayEmbeddingFields(input: Record<string, unknown>) {
  const {
    input_type: _inputType,
    provider: _provider,
    ...upstreamBody
  } = input;
  // OpenRouter accepts routing hints on embedding calls, but OpenAI-compatible
  // upstreams reject unknown gateway-only fields. Keep them in our public
  // contract while removing them before provider dispatch.
  return upstreamBody;
}

async function readEmbeddingControls(input: {
  apiKeyId: string;
  apiKeyName?: string | null;
  appCategories?: Array<string>;
  appTitle?: string | null;
  appUrl?: string | null;
  budgetResetInterval?: string | null;
  estimatedPromptTokens: number;
  model: GatewayModel;
  monthlyBudgetMicroUsd?: number | null;
  includeByokUsageInLimits: boolean;
  requestsPerMinute?: number | null;
  startedAt: number;
  userId: string;
  workspaceId?: string | null;
}): Promise<
  | {
      quota: UsageQuota;
      rateLimit: ApiKeyRateLimit;
      spendLimit: ApiKeySpendLimit;
      workspaceSpendLimit: WorkspaceSpendLimit;
    }
  | Response
> {
  const {
    getApiKeyRateLimit,
    getApiKeySpendLimit,
    getUsageQuotaForUser,
    getWorkspaceSpendLimit,
  } = await import("#/lib/usage.server");
  const rateLimit = await getApiKeyRateLimit(
    input.apiKeyId,
    input.requestsPerMinute,
  );

  if (!rateLimit.allowed) {
    return openAIError(
      `API key rate limit exceeded. Limit is ${rateLimit.limit} requests per minute.`,
      429,
      "rate_limit_exceeded",
      "rate_limit_error",
    );
  }

  const quota = await getUsageQuotaForUser(input.userId);

  if (!quota.allowed) {
    return openAIError(
      quota.reason === "daily_request_limit"
        ? "Daily request limit exceeded."
        : "Monthly estimated cost limit exceeded.",
      429,
      quota.reason ?? "quota_exceeded",
      "rate_limit_error",
    );
  }

  const spendLimit = await getApiKeySpendLimit(
    input.apiKeyId,
    input.monthlyBudgetMicroUsd,
    input.budgetResetInterval,
    input.includeByokUsageInLimits,
  );
  const workspaceSpendLimit = await getWorkspaceSpendLimit({
    workspaceId: input.workspaceId,
  });
  const estimatedCostMicroUsd = estimateModelCostMicroUsd({
    model: input.model,
    promptTokens: input.estimatedPromptTokens,
  });

  if (
    spendLimit.budgetMicroUsd !== null &&
    spendLimit.remainingMicroUsd !== null &&
    estimatedCostMicroUsd > spendLimit.remainingMicroUsd
  ) {
    return openAIError(
      "API key monthly budget exceeded.",
      429,
      "key_budget_exceeded",
      "rate_limit_error",
    );
  }

  if (
    workspaceSpendLimit.budgetMicroUsd !== null &&
    workspaceSpendLimit.remainingMicroUsd !== null &&
    (workspaceSpendLimit.allowed === false ||
      estimatedCostMicroUsd > workspaceSpendLimit.remainingMicroUsd)
  ) {
    const { logUsageRejectionEvent } = await import("#/lib/usage.server");
    const response = openAIError(
      "Workspace monthly budget exceeded.",
      429,
      "workspace_monthly_budget_exceeded",
      "rate_limit_error",
    );
    const rejectionEvent = await logUsageRejectionEvent({
      apiKeyId: input.apiKeyId,
      apiKeyName: input.apiKeyName,
      appCategories: input.appCategories,
      appTitle: input.appTitle,
      appUrl: input.appUrl,
      apiType: "embeddings",
      errorMessage: "workspace_monthly_budget_exceeded",
      latencyMs: Date.now() - input.startedAt,
      model: input.model.id,
      provider: input.model.provider,
      statusCode: 429,
      userId: input.userId,
      workspaceId: input.workspaceId,
    });
    applyWorkspaceSpendLimitHeaders(response, workspaceSpendLimit);
    response.headers.set("x-generation-id", rejectionEvent.id);
    return response;
  }

  return { quota, rateLimit, spendLimit, workspaceSpendLimit };
}

async function readEmbeddingRequestBody(request: Request) {
  try {
    return validateEmbeddingRequest(await request.json());
  } catch {
    return openAIError("Request body must be valid JSON.", 400, "invalid_json");
  }
}

function estimateEmbeddingPromptTokens(input: string | Array<string>) {
  const text = Array.isArray(input) ? input.join("\n") : input;

  return Math.max(1, Math.ceil(text.length / 4));
}

function estimateEmbeddingAuthorizationTokens(input: string | Array<string>) {
  const values = Array.isArray(input) ? input : [input];
  return values.reduce(
    (total, value) =>
      total + Math.max(1, new TextEncoder().encode(value).length),
    0,
  );
}

function createEmbeddingBillingTerms(input: {
  apiKeyId: string;
  authorizedPlatformChargeMicroUsd: number;
  gatewayRequestId: string;
  generationId: string;
  model: GatewayModel;
  userId: string;
  workspaceId: string | null;
}) {
  return captureUsageBillingTerms({
    authorizedPlatformChargeMicroUsd: input.authorizedPlatformChargeMicroUsd,
    fundingSource: { kind: "platform", provider: input.model.provider },
    identity: {
      apiKeyId: input.apiKeyId,
      gatewayRequestId: input.gatewayRequestId,
      generationId: input.generationId,
      surface: "embeddings",
      userId: input.userId,
      workspaceId: input.workspaceId,
    },
    price: {
      id: [
        "runtime",
        input.model.provider,
        input.model.id,
        input.model.pricing.inputPerMillionUsd,
        input.model.pricing.outputPerMillionUsd,
      ].join(":"),
      modelId: input.model.id,
      platformChargePricing: { ...input.model.pricing },
      provider: input.model.provider,
      upstreamPricing: { ...input.model.pricing },
    },
  });
}

export async function readEmbeddingUsageFromResponse(response: Response) {
  if (!response.headers.get("content-type")?.includes("application/json")) {
    return { hasReliableUsage: false, promptTokens: 0, totalTokens: 0 };
  }

  try {
    const json = (await response.json()) as {
      error?: { message?: string };
      usage?: {
        prompt_tokens?: number;
        total_tokens?: number;
      };
    };
    const hasReliableUsage =
      Number.isSafeInteger(json.usage?.prompt_tokens) &&
      Number.isSafeInteger(json.usage?.total_tokens) &&
      (json.usage?.prompt_tokens ?? -1) >= 0 &&
      (json.usage?.total_tokens ?? -1) >= (json.usage?.prompt_tokens ?? 0);
    const promptTokens = readTokenCount(json.usage?.prompt_tokens);
    return {
      errorMessage: response.ok ? undefined : json.error?.message,
      hasReliableUsage,
      promptTokens,
      totalTokens: readTokenCount(json.usage?.total_tokens) || promptTokens,
    };
  } catch {
    return { hasReliableUsage: false, promptTokens: 0, totalTokens: 0 };
  }
}

function applySpendLimitHeaders(
  response: Response,
  spendLimit: ApiKeySpendLimit | null,
) {
  if (!spendLimit?.budgetMicroUsd) {
    return;
  }

  response.headers.set(
    "x-key-monthly-budget-micro-usd",
    String(spendLimit.budgetMicroUsd),
  );
  response.headers.set(
    "x-key-monthly-budget-remaining-micro-usd",
    String(spendLimit.remainingMicroUsd ?? 0),
  );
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
    "x-workspace-monthly-budget-micro-usd",
    String(spendLimit.budgetMicroUsd),
  );
  response.headers.set(
    "x-workspace-monthly-budget-remaining-micro-usd",
    String(spendLimit.remainingMicroUsd ?? 0),
  );
}

function readProviderRequestId(response: Response) {
  return (
    response.headers.get("x-request-id") ??
    response.headers.get("request-id") ??
    undefined
  );
}

function readTokenCount(input: unknown) {
  return typeof input === "number" && Number.isSafeInteger(input) && input >= 0
    ? input
    : 0;
}

function readObject(input: unknown) {
  return input && typeof input === "object" && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {};
}
