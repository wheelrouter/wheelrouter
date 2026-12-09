import { createHash, randomUUID } from 'node:crypto'

import {
  estimateModelCostMicroUsd,
  findGatewayModel,
  getModelMaxInputPricePerMillionUsd,
  getModelMaxOutputPricePerMillionUsd,
  isModelAllowedByPolicy,
  type GatewayModel,
} from '#/lib/ai/models'
import { executeProviderByokAttempts } from '#/lib/ai/provider-byok-attempts.server'
import { createOpenAIResponse } from '#/lib/ai/providers/openai.server'
import {
  createResponsesStreamResponse,
  initializeResponsesResponse,
  type ResponsesStreamOutcome,
} from '#/lib/ai/responses-stream'
import {
  isResponsesChatCompatibilityRequest,
  toChatBodyFromResponses,
  toResponsesResponse,
} from '#/lib/ai/responses-chat-adapter'
import { readAppAttributionFromRequest } from '#/lib/gateway-core/app-attribution'
import { createGenerationRouteAttempts } from '#/lib/generation-route-attempts'
import {
  authenticateInferenceApiRequest,
  openAIError,
} from '#/lib/openai-compatible'
import {
  ApiKeyNoLongerAuthorizedError,
  ApiKeyTokenLimitExceededError,
  ApiKeyTokenReservationConflictError,
  applyApiKeyTokenLimitHeaders,
  finalizeApiKeyTokenReservation,
  markApiKeyTokenReservationDispatched,
  reserveApiKeyTokens,
} from '#/lib/api-key-token-limit.server'
import {
  InsufficientPlatformCreditsError,
  PlatformCreditReservationConflictError,
  preparePlatformBillingReservation,
  requireNewPlatformReservation,
  settlePlatformCredits,
  recordPendingPlatformStream,
} from '#/lib/inference-billing/platform-credit-reservation.server'
import {
  InferenceBillingReplayConflictError,
  markInferenceBillingAttemptDispatched,
  markInferenceBillingPendingReconciliation,
} from '#/lib/inference-billing/non-streaming-persistence.server'
import {
  closeResponsesBillingAttempts,
  createResponsesBillingTerms,
  type ResponsesBillingAttempt,
} from '#/lib/ai/responses-billing.server'
import { InferenceAdmissionLimitError, createInferenceAdmissionErrorResponse } from '#/lib/inference-admission.server'
import type {
  ApiKeyRateLimit,
  ApiKeySpendLimit,
  LogUsageEventInput,
  UsageQuota,
  WorkspaceSpendLimit,
} from '#/lib/usage.server'

export async function handleResponsesApiPost(request: Request) {
  const chatToolResponse = await handleResponsesChatCompatibilityRequest(request)
  if (chatToolResponse) return chatToolResponse

  const startedAt = Date.now()
  const appAttribution = readAppAttributionFromRequest(request)
  const authResult = await authenticateInferenceApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  let tokenReservationBaseId: string
  try {
    tokenReservationBaseId = createResponsesTokenReservationBaseId({
      apiKeyId: authResult.apiKeyId,
      idempotencyKey: request.headers.get('idempotency-key'),
      userId: authResult.userId,
      workspaceId: authResult.workspaceId,
    })
  } catch {
    return openAIError(
      'Idempotency-Key must contain 1 to 255 visible ASCII characters.',
      400,
      'invalid_idempotency_key',
      'invalid_request_error',
    )
  }

  const parsed = await readResponsesRequestBody(request)

  if (parsed instanceof Response) {
    return parsed
  }

  const model = findGatewayModel(parsed.model)

  if (!supportsOpenAIResponsesModel(model)) {
    return openAIError(
      'The requested Responses model is not available.',
      400,
      'model_not_found',
      'invalid_request_error',
      'model',
    )
  }

  if (process.env.SUB2API_MANAGED_ENABLED === 'true') {
    const { findCallableGatewayModel } = await import('#/lib/ai/runtime-model-catalog.server')
    const managedModel = await findCallableGatewayModel(model.id, {
      apiKeyId: authResult.apiKeyId,
      apiKeyHash: authResult.apiKeyHash,
      userId: authResult.userId,
      workspaceId: authResult.workspaceId,
    }).catch((error: unknown) => {
      if (error instanceof Error && error.message === 'managed_core_insufficient_balance') {
        return openAIError('Insufficient credits.', 402, 'insufficient_credits')
      }
      throw error
    })
    if (managedModel instanceof Response) return managedModel
    if (!managedModel) {
      return openAIError(
        'The requested model is not available for this managed account.',
        400,
        'model_not_found',
        'invalid_request_error',
        'model',
      )
    }
  }

  if (
    authResult.allowedModels.length > 0 &&
    !isModelAllowedByPolicy(model.id, authResult.allowedModels)
  ) {
    return openAIError(
      'This API key is not allowed to use the requested model.',
      403,
      'model_not_allowed',
      'permission_error',
      'model',
    )
  }

  const providerPolicyError = validateNativeResponsesProviderPolicy(parsed.body, model)
  if (providerPolicyError) return providerPolicyError

  const estimatedPromptTokens = estimateResponsesPromptTokens({
    input: parsed.input,
    instructions: parsed.body.instructions,
  })
  const estimatedOutputTokens =
    readPositiveInt(parsed.body.max_output_tokens) ?? 1024
  const estimatedCostMicroUsd = estimateModelCostMicroUsd({
    completionTokens: estimatedOutputTokens,
    model,
    promptTokens: estimatedPromptTokens,
  })
  const { evaluateOpenRouterGuardrailsForRequest } =
    await import('#/lib/guardrails.server')
  const guardrailDecision = await evaluateOpenRouterGuardrailsForRequest({
    apiKeyHash: authResult.apiKeyHash,
    estimatedCostMicroUsd,
    modelId: model.id,
    provider: model.provider,
    userId: authResult.userId,
  })

  if (guardrailDecision) {
    const response = createGuardrailRuntimeError(guardrailDecision)
    const { logUsageRejectionEvent } = await import('#/lib/usage.server')
    const rejectionEvent = await logUsageRejectionEvent({
      apiKeyId: authResult.apiKeyId,
      apiKeyName: authResult.apiKeyName,
      appCategories: appAttribution.appCategories,
      appTitle: appAttribution.appTitle,
      appUrl: appAttribution.appUrl,
      apiType: 'completions',
      errorMessage: guardrailDecision.code,
      latencyMs: Date.now() - startedAt,
      model: model.id,
      provider: model.provider,
      statusCode: 403,
      userId: authResult.userId,
      workspaceId: authResult.workspaceId,
    })
    response.headers.set('x-generation-id', rejectionEvent.id)
    return response
  }

  let guardrailFlagCount = 0
  let guardrailRedactionCount = 0
  let providerBoundBody = parsed.body
  const guardrailTexts = readResponsesGuardrailTexts(parsed.body)
  if (guardrailTexts.length > 0) {
    const aggregateLength = guardrailTexts.reduce(
      (length, text, index) => length + text.length + (index === 0 ? 0 : 1),
      0,
    )
    if (aggregateLength > RESPONSES_GUARDRAIL_MAX_INPUT_LENGTH) {
      return logResponsesContentGuardrailRejection({
        apiKeyId: authResult.apiKeyId,
        apiKeyName: authResult.apiKeyName,
        appCategories: appAttribution.appCategories,
        appTitle: appAttribution.appTitle,
        appUrl: appAttribution.appUrl,
        errorCode: 'guardrail_content_processing_failed',
        model,
        startedAt,
        userId: authResult.userId,
        workspaceId: authResult.workspaceId,
      })
    }
    try {
      const guardrailInputText = guardrailTexts.join('\n')
      const {
        countOpenRouterGuardrailFlagsForRequest,
        evaluateOpenRouterGuardrailContentForRequest,
        redactOpenRouterGuardrailContentForRequest,
      } = await import('#/lib/guardrails.server')
      const contentDecision = await evaluateOpenRouterGuardrailContentForRequest({
        apiKeyHash: authResult.apiKeyHash,
        inputText: guardrailInputText,
        userId: authResult.userId,
      })
      if (contentDecision) {
        return logResponsesContentGuardrailRejection({
          apiKeyId: authResult.apiKeyId,
          apiKeyName: authResult.apiKeyName,
          appCategories: appAttribution.appCategories,
          appTitle: appAttribution.appTitle,
          appUrl: appAttribution.appUrl,
          model,
          startedAt,
          userId: authResult.userId,
          workspaceId: authResult.workspaceId,
        })
      }

      const flagCount = await countOpenRouterGuardrailFlagsForRequest({
        apiKeyHash: authResult.apiKeyHash,
        inputText: guardrailInputText,
        userId: authResult.userId,
      })
      if (!Number.isSafeInteger(flagCount) || flagCount < 0) throw new Error()
      guardrailFlagCount = flagCount
      const redaction = await redactOpenRouterGuardrailContentForRequest({
        apiKeyHash: authResult.apiKeyHash,
        inputTexts: guardrailTexts,
        userId: authResult.userId,
      })
      if (!isValidResponsesGuardrailRedaction(redaction, guardrailTexts)) {
        throw new Error()
      }
      guardrailRedactionCount = redaction.redactionCount
      if (redaction.changed) {
        providerBoundBody = replaceResponsesGuardrailTexts(
          parsed.body,
          redaction.texts,
        )
      }
    } catch {
      return logResponsesContentGuardrailRejection({
        apiKeyId: authResult.apiKeyId,
        apiKeyName: authResult.apiKeyName,
        appCategories: appAttribution.appCategories,
        appTitle: appAttribution.appTitle,
        appUrl: appAttribution.appUrl,
        errorCode: 'guardrail_content_processing_failed',
        model,
        startedAt,
        userId: authResult.userId,
        workspaceId: authResult.workspaceId,
      })
    }
  }

  const controls = await readResponsesControls({
    apiKeyId: authResult.apiKeyId,
    apiKeyName: authResult.apiKeyName,
    appCategories: appAttribution.appCategories,
    appTitle: appAttribution.appTitle,
    appUrl: appAttribution.appUrl,
    budgetResetInterval: authResult.budgetResetInterval,
    estimatedPromptTokens,
    estimatedOutputTokens,
    model,
    monthlyBudgetMicroUsd: authResult.monthlyBudgetMicroUsd,
    includeByokUsageInLimits: authResult.includeByokUsageInLimits,
    requestsPerMinute: authResult.requestsPerMinute,
    startedAt,
    userId: authResult.userId,
    workspaceId: authResult.workspaceId,
  })

  if (controls instanceof Response) {
    return controls
  }

  if (process.env.SUB2API_MANAGED_ENABLED === 'true') {
    const { handleManagedCoreInference } = await import('#/lib/sub2api-managed-inference.server')
    return handleManagedCoreInference({
      actor: authResult, request, body: { ...providerBoundBody, max_output_tokens: estimatedOutputTokens, store: false },
      model, endpoint: '/responses', requestId: tokenReservationBaseId,
      generationId: `gen_${createHash('sha256').update(tokenReservationBaseId).digest('hex')}`,
      estimatedTokens: estimatedPromptTokens + estimatedOutputTokens, estimatedCostMicroUsd,
      guardrailFlagCount,
      guardrailRedactionCount,
    })
  }

  const byokCredentials = await readResponsesByokCredentials({
    apiKeyHash: authResult.apiKeyHash,
    model,
    userId: authResult.userId,
    workspaceId: authResult.workspaceId,
  })
  const upstreamBody = {
    ...stripGatewayResponsesFields(providerBoundBody),
    model: model.upstreamModel,
    max_output_tokens: estimatedOutputTokens,
    store: false,
  }
  const upstreamAbort = new AbortController()
  const upstreamSignal = AbortSignal.any([request.signal, upstreamAbort.signal])
  const tokenAttempts = new Map<
    number,
    { dispatchState: 'prepared' | 'dispatched' | 'unknown'; requestId: string }
  >()
  const billingAttempts = new Map<number, ResponsesBillingAttempt>()
  const generationId = `gen_${createHash('sha256').update(tokenReservationBaseId).digest('hex')}`
  let upstreamResult: Awaited<ReturnType<typeof executeProviderByokAttempts>>
  try {
    upstreamResult = await executeProviderByokAttempts({
      beforeAttempt: async ({ attemptIndex, credential }) => {
        const requestId = `${tokenReservationBaseId}:${attemptIndex}`
        const reservation = await reserveApiKeyTokens({
          apiKeyId: authResult.apiKeyId,
          generationId,
          modelId: model.id,
          admissionId: tokenReservationBaseId,
          estimatedCostMicroUsd,
          estimatedTokens: estimatedPromptTokens + estimatedOutputTokens,
          includeByokUsageInLimits: authResult.includeByokUsageInLimits,
          isByok: Boolean(credential),
          requestId,
        })
        if (!reservation.created) {
          throw new ApiKeyTokenReservationConflictError()
        }
        const attempt: {
          dispatchState: 'prepared' | 'dispatched' | 'unknown'
          requestId: string
        } = { dispatchState: 'prepared', requestId }
        tokenAttempts.set(attemptIndex, attempt)
        if (!credential) {
          const terms = createResponsesBillingTerms({
            apiKeyId: authResult.apiKeyId,
            authorizedPlatformChargeMicroUsd: estimatedCostMicroUsd,
            gatewayRequestId: tokenReservationBaseId,
            generationId,
            model,
            userId: authResult.userId,
            workspaceId: authResult.workspaceId,
          })
          const prepared = await preparePlatformBillingReservation({
            attemptIndex,
            endpointRef: 'openai:responses',
            terms,
            upstreamModelId: model.upstreamModel,
          })
          requireNewPlatformReservation(prepared.reservationCreated)
          const billingAttempt: ResponsesBillingAttempt = { dispatchState: 'prepared', terms }
          billingAttempts.set(attemptIndex, billingAttempt)
          try {
            await markInferenceBillingAttemptDispatched({
              attemptIndex,
              requestId: tokenReservationBaseId,
            })
          } catch (error) {
            billingAttempt.dispatchState = 'unknown'
            throw error
          }
          billingAttempt.dispatchState = 'dispatched'
        }
        try {
          await markApiKeyTokenReservationDispatched({
            apiKeyId: authResult.apiKeyId,
            requestId,
          })
        } catch (error) {
          attempt.dispatchState = 'unknown'
          throw error
        }
        attempt.dispatchState = 'dispatched'
      },
      credentials: byokCredentials,
      execute: (credential) =>
        createOpenAIResponse(upstreamBody, {
          apiKeyOverride: credential?.apiKey,
          signal: upstreamSignal,
        }),
      signal: upstreamSignal,
    })
  } catch (error) {
    await closeResponsesTokenAttempts(tokenAttempts)
    await closeResponsesBillingAttempts(billingAttempts)
    if (error instanceof InferenceAdmissionLimitError) return createInferenceAdmissionErrorResponse(error)
    if (error instanceof InsufficientPlatformCreditsError) {
      return openAIError('Insufficient credits.', 402, error.code, 'api_error')
    }
    if (error instanceof PlatformCreditReservationConflictError ||
        error instanceof InferenceBillingReplayConflictError) {
      return createResponsesIdempotencyConflictResponse()
    }
    if (error instanceof ApiKeyTokenReservationConflictError) {
      return createResponsesIdempotencyConflictResponse()
    }
    if (error instanceof ApiKeyTokenLimitExceededError) {
      const response = openAIError(
        error.message,
        429,
        error.code,
        'rate_limit_error',
      )
      applyApiKeyTokenLimitHeaders(response, error)
      const { applyLimitHeaders } = await import('#/lib/usage.server')
      applyLimitHeaders(response, {
        quota: controls.quota,
        rateLimit: controls.rateLimit,
      })
      applySpendLimitHeaders(response, controls.spendLimit)
      applyWorkspaceSpendLimitHeaders(response, controls.workspaceSpendLimit)
      return response
    }
    if (error instanceof ApiKeyNoLongerAuthorizedError) {
      return openAIError(
        'API key is no longer authorized.',
        403,
        error.code,
        'authentication_error',
      )
    }
    throw error
  }
  const selectedAttemptIndex = upstreamResult.attempts.length - 1
  const selectedTokenAttempt = tokenAttempts.get(selectedAttemptIndex)
  const selectedBillingAttempt = billingAttempts.get(selectedAttemptIndex)
  for (const [attemptIndex, attempt] of billingAttempts) {
    if (attemptIndex !== selectedAttemptIndex) {
      await markInferenceBillingPendingReconciliation({
        requestId: attempt.terms.identity.gatewayRequestId,
      })
    }
  }
  await Promise.allSettled(
    [...tokenAttempts.entries()]
      .filter(([attemptIndex]) => attemptIndex !== selectedAttemptIndex)
      .map(([, attempt]) =>
        finalizeApiKeyTokenReservation({
          outcome: { dispatched: true, kind: 'unknown' },
          requestId: attempt.requestId,
        }),
      ),
  )
  if (parsed.body.stream === true && selectedTokenAttempt) {
    await finalizeResponsesTokenAttempt(
      selectedTokenAttempt,
      { dispatched: true, kind: 'unknown' },
    )
  }
  return initializeResponsesResponse({
    upstream: upstreamResult.response,
    abortUpstream: () => upstreamAbort.abort(),
    initialize: async () => {
      const byokCredential = upstreamResult.credential
      let response = await sanitizeResponsesProviderFailure(
        upstreamResult.response,
      )
      const routeTrace = sanitizeResponsesRouteTrace(upstreamResult.attempts)
      const routeAttempts = serializeResponsesRouteAttempts({
        attempts: routeTrace,
        model: model.id,
        provider: model.provider,
      })
      response.headers.set('x-gateway-provider', model.provider)
      response.headers.set(
        'x-gateway-fallback-used',
        String(upstreamResult.attempts.length > 1),
      )
      response.headers.set('x-gateway-route-attempts', routeAttempts)
      response.headers.set('x-gateway-upstream-model', model.upstreamModel)

      if (byokCredential) {
        response.headers.set('x-gateway-byok', 'true')
        response.headers.set('x-gateway-byok-credential-id', byokCredential.id)
        response.headers.set(
          'x-gateway-byok-credential-label',
          byokCredential.label,
        )
      }

      const isStreaming = parsed.body.stream === true && response.ok
      const usage = isStreaming
        ? {
            completionTokens: 0,
            hasReliableUsage: false,
            promptTokens: 0,
            totalTokens: 0,
            errorMessage: 'stream_accounting_pending',
          }
        : await readResponsesUsageFromResponse(response.clone())
      if (selectedTokenAttempt && !isStreaming) {
        await finalizeResponsesTokenAttempt(
          selectedTokenAttempt,
          response.ok && usage.hasReliableUsage
            ? {
                actualTokens: usage.promptTokens + usage.completionTokens,
                dispatched: true,
                kind: 'succeeded',
              }
            : { dispatched: true, kind: 'unknown' },
        )
      }
      const costMicroUsd = response.ok && usage.hasReliableUsage
        ? estimateModelCostMicroUsd({
            completionTokens: usage.completionTokens,
            model,
            promptTokens: usage.promptTokens,
          })
        : null
      const isByok = Boolean(byokCredential)
      const { logUsageEvent, applyLimitHeaders } =
        await import('#/lib/usage.server')
      const usageInput: LogUsageEventInput = {
      id: generationId,
        apiKeyId: authResult.apiKeyId,
        apiKeyName: authResult.apiKeyName,
        appCategories: appAttribution.appCategories,
        appTitle: appAttribution.appTitle,
        appUrl: appAttribution.appUrl,
        apiType: 'completions',
        byokCredentialId: byokCredential?.id,
        completionTokens: usage.completionTokens,
        costMicroUsd,
        errorMessage: !isStreaming && costMicroUsd === null
          ? response.ok ? 'response_usage_unavailable' : 'response_provider_failure'
          : usage.errorMessage,
        guardrailFlagCount,
        guardrailRedactionCount,
        latencyMs: Date.now() - startedAt,
        model: model.id,
        promptTokens: usage.promptTokens,
        provider: model.provider,
        providerRequestId: readProviderRequestId(response),
        routeAttempts,
        isByok,
        statusCode: response.status,
        streamed: isStreaming,
        streamAccountingState: isStreaming ? 'pending' : null,
        totalTokens: usage.totalTokens,
        userId: authResult.userId,
        workspaceId: authResult.workspaceId,
      }
      let usageEvent
      if (selectedBillingAttempt) {
        usageEvent = { id: generationId }
        if (isStreaming) {
          // Insert the usage row together with settlement, or with a terminal
          // unknown outcome. A preliminary row would conflict with settlement.
        } else if (response.ok && costMicroUsd !== null) {
          try {
            const settlement = await settlePlatformCredits({
              billingFinalization: {
                attemptIndex: selectedAttemptIndex,
                providerRequestId: readProviderRequestId(response),
                upstreamCostMicroUsd: costMicroUsd,
              },
              description: `Responses usage for ${model.id}`,
              terms: selectedBillingAttempt.terms,
              usage: { ...usageInput, id: generationId },
            })
            usageEvent = settlement.usageEvent
            response.headers.set('x-credits-balance-micro-usd',
              String(settlement.wallet.balanceMicroUsd))
          } catch (error) {
            await markInferenceBillingPendingReconciliation({ requestId: tokenReservationBaseId })
            throw error
          }
        } else {
          await markInferenceBillingPendingReconciliation({ requestId: tokenReservationBaseId })
          usageEvent = await logUsageEvent({ ...usageInput, id: generationId, costMicroUsd: null })
        }
      } else {
        usageEvent = await logUsageEvent(usageInput)
      }

      response.headers.set('x-generation-id', usageEvent.id)
      response = isStreaming
        ? createResponsesStreamResponse(response, {
            generationId: usageEvent.id,
            modelId: model.id,
            signal: request.signal,
            abortUpstream: () => upstreamAbort.abort(),
            onOutcome: async (outcome) => {
              try {
                await finalizeResponsesStreamOutcome(outcome, {
                  generationId: usageEvent.id,
                  isByok,
                  model,
                  billingAttempt: selectedBillingAttempt,
                  attemptIndex: selectedAttemptIndex,
                  usageInput,
                  providerRequestId: readProviderRequestId(response),
                  startedAt,
                  userId: authResult.userId,
                })
              } finally {
                if (
                  selectedTokenAttempt &&
                  (outcome.status === 'completed' || outcome.status === 'incomplete') &&
                  outcome.usage
                ) {
                  await finalizeResponsesTokenAttempt(selectedTokenAttempt, {
                    actualTokens: outcome.usage.totalTokens,
                    dispatched: true,
                    kind: 'succeeded',
                  })
                }
              }
            },
          })
        : await attachResponsesUsageCost(response, {
            costMicroUsd,
            generationId: usageEvent.id,
            modelId: model.id,
          })

      applyLimitHeaders(response, {
        quota: controls.quota,
        rateLimit: controls.rateLimit,
      })
      applySpendLimitHeaders(response, controls.spendLimit)
      applyWorkspaceSpendLimitHeaders(response, controls.workspaceSpendLimit)

      return response
    },
  }).catch(async (error) => {
    await closeResponsesBillingAttempts(billingAttempts).catch(() => undefined)
    throw error
  })
}

async function handleResponsesChatCompatibilityRequest(request: Request) {
  let body: unknown
  try {
    body = await request.clone().json()
  } catch {
    return null
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  if (!isResponsesChatCompatibilityRequest(body as Record<string, unknown>))
    return null

  const authResult = await authenticateInferenceApiRequest(request)
  if (authResult instanceof Response) return authResult
  const chatBody = toChatBodyFromResponses(body as Record<string, unknown>)
  if (chatBody instanceof Response) return chatBody
  const { handleChatCompletionsApiPost } =
    await import('#/lib/ai/chat-completions-api.server')
  const chatResponse = await handleChatCompletionsApiPost(
    new Request(request.url, {
      body: JSON.stringify(chatBody),
      headers: request.headers,
      method: 'POST',
      signal: request.signal,
    }),
    { authenticated: authResult, billingSurface: 'responses' },
  )
  return toResponsesResponse(chatResponse)
}

export function supportsOpenAIResponsesModel(
  model: GatewayModel | null | undefined,
): model is GatewayModel {
  return Boolean(
    model &&
    model.provider === 'openai' &&
    (model.capabilities.output as Array<string>).includes('text'),
  )
}

export function stripGatewayResponsesFields(input: Record<string, unknown>) {
  const { provider: _provider, ...upstreamBody } = input
  return upstreamBody
}

const RESPONSES_GUARDRAIL_MAX_INPUT_LENGTH = 65_536

function readResponsesGuardrailTexts(body: Record<string, unknown>) {
  const texts: Array<string> = []
  if (typeof body.instructions === 'string') texts.push(body.instructions)
  visitResponsesGuardrailInput(body.input, (text) => texts.push(text))
  return texts
}

function visitResponsesGuardrailInput(
  input: unknown,
  visit: (text: string) => void,
) {
  if (typeof input === 'string') {
    visit(input)
    return
  }
  const items = Array.isArray(input) ? input : [input]
  for (const item of items) {
    if (typeof item === 'string') {
      visit(item)
      continue
    }
    const record = readObject(item)
    if (!record) continue
    if (isResponsesGuardrailTextPart(record)) {
      visit(record.text)
      continue
    }
    if (!Array.isArray(record.content)) continue
    for (const part of record.content) {
      const contentPart = readObject(part)
      if (contentPart && isResponsesGuardrailTextPart(contentPart)) {
        visit(contentPart.text)
      }
    }
  }
}

function replaceResponsesGuardrailTexts(
  body: Record<string, unknown>,
  replacements: ReadonlyArray<string>,
) {
  let replacementIndex = 0
  const replaceText = () => replacements[replacementIndex++]!
  const replaceInput = (input: unknown): unknown => {
    if (typeof input === 'string') return replaceText()
    if (Array.isArray(input)) return input.map(replaceInputItem)
    return replaceInputItem(input)
  }
  const replaceInputItem = (item: unknown): unknown => {
    if (typeof item === 'string') return replaceText()
    const record = readObject(item)
    if (!record) return item
    if (isResponsesGuardrailTextPart(record)) {
      return { ...record, text: replaceText() }
    }
    if (!Array.isArray(record.content)) return item
    let changed = false
    const content = record.content.map((part) => {
      const contentPart = readObject(part)
      if (!contentPart || !isResponsesGuardrailTextPart(contentPart)) return part
      changed = true
      return { ...contentPart, text: replaceText() }
    })
    return changed ? { ...record, content } : item
  }

  const nextBody = { ...body }
  if (typeof body.instructions === 'string') {
    nextBody.instructions = replaceText()
  }
  nextBody.input = replaceInput(body.input)
  return nextBody
}

function isResponsesGuardrailTextPart(
  value: Record<string, unknown>,
): value is Record<string, unknown> & { text: string } {
  return (
    (value.type === 'input_text' || value.type === 'output_text') &&
    typeof value.text === 'string'
  )
}

function isValidResponsesGuardrailRedaction(
  value: unknown,
  originals: ReadonlyArray<string>,
): value is {
  changed: boolean
  redactionCount: number
  texts: Array<string>
} {
  const record = readObject(value)
  if (
    !record ||
    typeof record.changed !== 'boolean' ||
    !Number.isSafeInteger(record.redactionCount) ||
    (record.redactionCount as number) < 0 ||
    !Array.isArray(record.texts) ||
    record.texts.length !== originals.length ||
    !record.texts.every((text) => typeof text === 'string')
  ) return false
  let aggregateLength = 0
  for (const [index, text] of record.texts.entries()) {
    aggregateLength += text.length + (index === 0 ? 0 : 1)
    if (aggregateLength > RESPONSES_GUARDRAIL_MAX_INPUT_LENGTH) return false
  }
  const changed = record.texts.some((text, index) => text !== originals[index])
  return record.changed === changed && (changed ? record.redactionCount !== 0 : record.redactionCount === 0)
}

export function createResponsesTokenReservationBaseId(input: {
  apiKeyId: string
  idempotencyKey: string | null
  userId: string
  workspaceId: string | null
}) {
  if (input.idempotencyKey === null) {
    return `responses:${randomUUID()}`
  }
  if (!/^[\x21-\x7e]{1,255}$/.test(input.idempotencyKey)) {
    throw new Error('Invalid Idempotency-Key.')
  }
  const scope = JSON.stringify([
    input.userId,
    input.workspaceId,
    input.apiKeyId,
    'responses',
    input.idempotencyKey,
  ])
  return `responses:${createHash('sha256').update(scope).digest('hex')}`
}

export function createResponsesIdempotencyConflictResponse() {
  return openAIError(
    'A Responses request with this Idempotency-Key is already in progress or complete.',
    409,
    'idempotency_conflict',
    'invalid_request_error',
  )
}

async function closeResponsesTokenAttempts(
  attempts: Map<
    number,
    {
      dispatchState: 'prepared' | 'dispatched' | 'unknown'
      requestId: string
    }
  >,
) {
  await Promise.allSettled(
    [...attempts.values()].map((attempt) =>
      finalizeApiKeyTokenReservation({
        outcome:
          attempt.dispatchState === 'prepared'
            ? { dispatched: false, kind: 'failed' }
            : { dispatched: true, kind: 'unknown' },
        requestId: attempt.requestId,
      }),
    ),
  )
}

async function finalizeResponsesTokenAttempt(
  attempt: { requestId: string },
  outcome: Parameters<typeof finalizeApiKeyTokenReservation>[0]['outcome'],
) {
  await finalizeApiKeyTokenReservation({
    outcome,
    requestId: attempt.requestId,
  }).catch((error) => {
    console.error('Responses token reservation requires reconciliation', {
      category: error instanceof Error ? error.name : 'unknown_error',
      requestId: attempt.requestId,
    })
  })
}

export function createResponsesRouteAttempts(
  input: Parameters<typeof createGenerationRouteAttempts>[0],
) {
  return createGenerationRouteAttempts({
    ...input,
    attempts: sanitizeResponsesRouteTrace(input.attempts),
  })
}

export function sanitizeResponsesRouteTrace(
  attempts: Parameters<typeof createGenerationRouteAttempts>[0]['attempts'],
) {
  return attempts.map((attempt) => {
    if (attempt.status !== 500) {
      return attempt
    }

    const { providerCode: _providerCode, ...safeAttempt } = attempt
    return safeAttempt
  })
}

export function serializeResponsesRouteAttempts(
  input: Parameters<typeof createGenerationRouteAttempts>[0],
) {
  return JSON.stringify(createResponsesRouteAttempts(input))
}

export async function sanitizeResponsesProviderFailure(response: Response) {
  if (response.ok) {
    return response
  }

  const errorType =
    response.headers.get('x-provider-error-type')?.trim() ||
    responsesErrorTypeForStatus(response.status)
  const message =
    response.status === 500
      ? 'Internal server error.'
      : await readResponsesProviderErrorMessage(response)
  const headers = new Headers()
  headers.set('content-type', 'application/json')

  for (const name of [
    'retry-after',
    'x-provider-attempts',
    'x-provider-error-type',
    'x-request-id',
    'x-upstream-provider',
    'x-upstream-status',
  ]) {
    const value = response.headers.get(name)
    if (value) {
      headers.set(name, value)
    }
  }
  if (response.status !== 500) {
    const providerCode = response.headers.get('x-provider-code')
    if (providerCode) {
      headers.set('x-provider-code', providerCode)
    }
  }

  return Response.json(
    {
      error: {
        code: responsesErrorCode(errorType),
        message,
      },
      error_type: errorType,
      metadata: null,
    },
    {
      headers,
      status: response.status,
      statusText: response.statusText,
    },
  )
}

function responsesErrorCode(errorType: string) {
  if (errorType === 'rate_limit_exceeded') {
    return 'rate_limit_exceeded'
  }
  if (
    errorType === 'context_length_exceeded' ||
    errorType === 'invalid_request'
  ) {
    return 'invalid_prompt'
  }
  if (errorType === 'content_policy_violation') {
    return 'image_content_policy_violation'
  }
  return 'server_error'
}

function responsesErrorTypeForStatus(status: number) {
  if (status === 400) return 'invalid_request'
  if (status === 429) return 'rate_limit_exceeded'
  if (status === 502) return 'provider_unavailable'
  if (status === 503) return 'provider_overloaded'
  if (status === 504) return 'timeout'
  return status >= 500 ? 'server' : 'unmapped'
}

async function readResponsesProviderErrorMessage(response: Response) {
  try {
    const body = (await response.clone().json()) as {
      error?: { message?: unknown }
    }
    if (
      typeof body.error?.message === 'string' &&
      body.error.message.trim().length > 0
    ) {
      return body.error.message
    }
  } catch {
    // Fall through to the stable provider failure message.
  }

  return 'Upstream provider request failed.'
}

export async function attachResponsesUsageCost(
  response: Response,
  input: { costMicroUsd: number | null; generationId: string; modelId: string },
) {
  if (
    !response.ok ||
    !response.headers.get('content-type')?.includes('application/json')
  ) {
    return response
  }

  try {
    const json = (await response.json()) as Record<string, unknown>
    const usage =
      json.usage && typeof json.usage === 'object' && !Array.isArray(json.usage)
        ? (json.usage as Record<string, unknown>)
        : {}

    return Response.json(
      {
        ...json,
        id:
          typeof json.id === 'string' && json.id.trim()
            ? json.id
            : input.generationId,
        model: input.modelId,
        upstream_model:
          typeof json.model === 'string' && json.model !== input.modelId
            ? json.model
            : undefined,
        gateway_generation_id: input.generationId,
        usage: {
          ...usage,
          cost: input.costMicroUsd === null ? null : input.costMicroUsd / 1_000_000,
          cost_micro_usd: input.costMicroUsd,
          cost_details: {
            ...readObject(usage.cost_details),
            gateway_cost_micro_usd: input.costMicroUsd,
          },
        },
      },
      {
        headers: response.headers,
        status: response.status,
        statusText: response.statusText,
      },
    )
  } catch {
    return response
  }
}

async function readResponsesControls(input: {
  apiKeyId: string
  apiKeyName?: string | null
  appCategories?: Array<string>
  appTitle?: string | null
  appUrl?: string | null
  budgetResetInterval?: string | null
  estimatedOutputTokens: number
  estimatedPromptTokens: number
  model: GatewayModel
  monthlyBudgetMicroUsd?: number | null
  includeByokUsageInLimits: boolean
  requestsPerMinute?: number | null
  startedAt: number
  userId: string
  workspaceId?: string | null
}): Promise<
  | {
      quota: UsageQuota
      rateLimit: ApiKeyRateLimit
      spendLimit: ApiKeySpendLimit
      workspaceSpendLimit: WorkspaceSpendLimit
    }
  | Response
> {
  const {
    getApiKeyRateLimit,
    getApiKeySpendLimit,
    getUsageQuotaForUser,
    getWorkspaceSpendLimit,
  } = await import('#/lib/usage.server')
  const rateLimit = await getApiKeyRateLimit(
    input.apiKeyId,
    input.requestsPerMinute,
  )

  if (!rateLimit.allowed) {
    return openAIError(
      `API key rate limit exceeded. Limit is ${rateLimit.limit} requests per minute.`,
      429,
      'rate_limit_exceeded',
      'rate_limit_error',
    )
  }

  const quota = await getUsageQuotaForUser(input.userId)

  if (!quota.allowed) {
    return openAIError(
      quota.reason === 'daily_request_limit'
        ? 'Daily request limit exceeded.'
        : 'Monthly estimated cost limit exceeded.',
      429,
      quota.reason ?? 'quota_exceeded',
      'rate_limit_error',
    )
  }

  const spendLimit = await getApiKeySpendLimit(
    input.apiKeyId,
    input.monthlyBudgetMicroUsd,
    input.budgetResetInterval,
    input.includeByokUsageInLimits,
  )
  const workspaceSpendLimit = await getWorkspaceSpendLimit({
    workspaceId: input.workspaceId,
  })
  const estimatedCostMicroUsd = estimateModelCostMicroUsd({
    completionTokens: input.estimatedOutputTokens,
    model: input.model,
    promptTokens: input.estimatedPromptTokens,
  })

  if (
    spendLimit.budgetMicroUsd !== null &&
    spendLimit.remainingMicroUsd !== null &&
    estimatedCostMicroUsd > spendLimit.remainingMicroUsd
  ) {
    return openAIError(
      'API key monthly budget exceeded.',
      429,
      'key_budget_exceeded',
      'rate_limit_error',
    )
  }

  if (
    workspaceSpendLimit.budgetMicroUsd !== null &&
    workspaceSpendLimit.remainingMicroUsd !== null &&
    (workspaceSpendLimit.allowed === false ||
      estimatedCostMicroUsd > workspaceSpendLimit.remainingMicroUsd)
  ) {
    const { logUsageRejectionEvent } = await import('#/lib/usage.server')
    const response = openAIError(
      'Workspace monthly budget exceeded.',
      429,
      'workspace_monthly_budget_exceeded',
      'rate_limit_error',
    )
    const rejectionEvent = await logUsageRejectionEvent({
      apiKeyId: input.apiKeyId,
      apiKeyName: input.apiKeyName,
      appCategories: input.appCategories,
      appTitle: input.appTitle,
      appUrl: input.appUrl,
      apiType: 'completions',
      errorMessage: 'workspace_monthly_budget_exceeded',
      latencyMs: Date.now() - input.startedAt,
      model: input.model.id,
      provider: input.model.provider,
      statusCode: 429,
      userId: input.userId,
      workspaceId: input.workspaceId,
    })
    applyWorkspaceSpendLimitHeaders(response, workspaceSpendLimit)
    response.headers.set('x-generation-id', rejectionEvent.id)
    return response
  }

  return { quota, rateLimit, spendLimit, workspaceSpendLimit }
}

async function readResponsesByokCredentials(input: {
  apiKeyHash: string
  model: GatewayModel
  userId: string
  workspaceId: string | null
}) {
  const { findByokCredentialsForRoute } = await import('#/lib/byok.server')

  return findByokCredentialsForRoute({
    apiKeyHash: input.apiKeyHash,
    modelId: input.model.id,
    provider: input.model.provider,
    userId: input.userId,
    workspaceId: input.workspaceId,
  })
}

async function readResponsesRequestBody(request: Request) {
  let body: unknown

  try {
    body = await request.json()
  } catch {
    return openAIError('Request body must be valid JSON.', 400, 'invalid_json')
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return openAIError(
      'Request body must be a JSON object.',
      400,
      'invalid_body',
    )
  }

  const record = body as Record<string, unknown>
  // Remote histories and background jobs cannot be bounded by this request's
  // prompt/token authorization. The gateway advertises stateless Responses.
  const unsupportedControl =
    record.previous_response_id != null ? 'previous_response_id'
    : record.conversation != null ? 'conversation'
    : record.prompt != null ? 'prompt'
    : record.background !== undefined && record.background !== null && record.background !== false ? 'background'
    : record.store !== undefined && record.store !== false ? 'store'
    : null
  if (unsupportedControl) {
    return openAIError(
      `The stateless Responses endpoint does not support ${unsupportedControl}.`,
      400, 'unsupported_responses_control', 'invalid_request_error', unsupportedControl,
    )
  }
  const model = record.model

  if (typeof model !== 'string' || !model.trim()) {
    return openAIError(
      'model must be a non-empty string.',
      400,
      'invalid_model',
      'invalid_request_error',
      'model',
    )
  }

  if (record.stream !== undefined && typeof record.stream !== 'boolean') {
    return openAIError(
      'stream must be a boolean when provided.',
      400,
      'invalid_stream',
      'invalid_request_error',
      'stream',
    )
  }

  const input = record.input

  if (typeof input === 'undefined' || input === null) {
    return openAIError(
      'input is required.',
      400,
      'invalid_input',
      'invalid_request_error',
      'input',
    )
  }

  const maxOutputTokens = record.max_output_tokens
  if (
    maxOutputTokens !== null &&
    typeof maxOutputTokens !== 'undefined' &&
    (typeof maxOutputTokens !== 'number' ||
      !Number.isInteger(maxOutputTokens) ||
      maxOutputTokens <= 0)
  ) {
    return openAIError(
      'max_output_tokens must be a positive integer when provided.',
      400,
      'invalid_max_output_tokens',
      'invalid_request_error',
      'max_output_tokens',
    )
  }

  return { body: record, input, model }
}

async function finalizeResponsesStreamOutcome(
  outcome: ResponsesStreamOutcome,
  input: {
    generationId: string
    isByok: boolean
    model: GatewayModel
    billingAttempt?: ResponsesBillingAttempt
    attemptIndex: number
    usageInput: LogUsageEventInput
    providerRequestId?: string
    startedAt: number
    userId: string
  },
) {
  const statusCode =
    outcome.status === 'cancelled'
      ? 499
      : outcome.status === 'failed' || outcome.status === 'interrupted'
        ? 502
        : 200
  const latencyMs = Date.now() - input.startedAt
  if (input.billingAttempt) {
    const terminalUsage = (outcome.status === 'completed' || outcome.status === 'incomplete')
      ? outcome.usage : null
    if (terminalUsage) {
      const costMicroUsd = estimateModelCostMicroUsd({ ...terminalUsage, model: input.model })
      try {
        await settlePlatformCredits({
          billingFinalization: {
            attemptIndex: input.attemptIndex,
            providerRequestId: input.providerRequestId,
            upstreamCostMicroUsd: costMicroUsd,
          },
          description: `Responses usage for ${input.model.id}`,
          terms: input.billingAttempt.terms,
          usage: {
            ...input.usageInput,
            ...terminalUsage,
            id: input.generationId,
            costMicroUsd,
            finishReason: outcome.status,
            latencyMs,
            statusCode,
            streamAccountingClosedAt: new Date(),
            streamAccountingState: 'finalized',
          },
        })
        return
      } catch (error) {
        await markInferenceBillingPendingReconciliation({
          requestId: input.billingAttempt.terms.identity.gatewayRequestId,
        })
        throw error
      }
    }
    await recordPendingPlatformStream({
      terms: input.billingAttempt.terms,
      usage: {
        ...input.usageInput,
        id: input.generationId,
        costMicroUsd: null,
        errorMessage: outcome.errorMessage ?? 'stream_usage_unavailable',
        finishReason: outcome.status,
        latencyMs,
        statusCode,
        streamAccountingState: 'pending',
      },
    })
    return
  }
  if (!outcome.usage || (outcome.status !== 'completed' && outcome.status !== 'incomplete')) {
    // A stopped stream may still have incurred upstream cost. Keep it recoverable,
    // with no wallet debit and no fabricated zero-cost finalization.
    const { and, eq } = await import('drizzle-orm')
    const { db } = await import('#/db')
    const { usageEvent } = await import('#/db/schema')
    await db
      .update(usageEvent)
      .set({
        costMicroUsd: null,
        errorMessage: outcome.errorMessage ?? 'stream_usage_unavailable',
        finishReason: outcome.status,
        latencyMs,
        statusCode: String(statusCode),
      })
      .where(
        and(
          eq(usageEvent.id, input.generationId),
          eq(usageEvent.streamAccountingState, 'pending'),
        ),
      )
    return
  }
  const { finalizeStreamingUsageBilling } = await import('#/lib/credits.server')
  await finalizeStreamingUsageBilling({
    ...outcome.usage,
    costMicroUsd: estimateModelCostMicroUsd({
      ...outcome.usage,
      model: input.model,
    }),
    errorMessage: outcome.errorMessage,
    finishReason: outcome.status,
    isByok: input.isByok,
    latencyMs,
    statusCode,
    usageEventId: input.generationId,
    userId: input.userId,
  })
}

function estimateResponsesPromptTokens(input: unknown) {
  const serialized = typeof input === 'string' ? input : JSON.stringify(input)
  // UTF-8 bytes are a conservative input allowance, including instructions.
  return Math.max(1, new TextEncoder().encode(serialized ?? '').length)
}

export async function readResponsesUsageFromResponse(response: Response) {
  if (!response.headers.get('content-type')?.includes('application/json')) {
    return {
      completionTokens: 0,
      hasReliableUsage: false,
      promptTokens: 0,
      totalTokens: 0,
    }
  }

  try {
    const json = (await response.json()) as {
      error?: { message?: string }
      usage?: {
        input_tokens?: number
        output_tokens?: number
        total_tokens?: number
      }
    }
    const hasReliableUsage =
      Number.isSafeInteger(json.usage?.input_tokens) &&
      json.usage!.input_tokens! >= 0 &&
      Number.isSafeInteger(json.usage?.output_tokens) &&
      json.usage!.output_tokens! >= 0
    const promptTokens = readTokenCount(json.usage?.input_tokens)
    const completionTokens = readTokenCount(json.usage?.output_tokens)
    return {
      completionTokens,
      errorMessage: response.ok ? undefined : json.error?.message,
      hasReliableUsage,
      promptTokens,
      totalTokens:
        readTokenCount(json.usage?.total_tokens) ||
        promptTokens + completionTokens,
    }
  } catch {
    return {
      completionTokens: 0,
      hasReliableUsage: false,
      promptTokens: 0,
      totalTokens: 0,
    }
  }
}

function applySpendLimitHeaders(
  response: Response,
  spendLimit: ApiKeySpendLimit | null,
) {
  if (!spendLimit?.budgetMicroUsd) {
    return
  }

  response.headers.set(
    'x-key-monthly-budget-micro-usd',
    String(spendLimit.budgetMicroUsd),
  )
  response.headers.set(
    'x-key-monthly-budget-remaining-micro-usd',
    String(spendLimit.remainingMicroUsd ?? 0),
  )
}

function applyWorkspaceSpendLimitHeaders(
  response: Response,
  spendLimit: WorkspaceSpendLimit | null,
) {
  if (!spendLimit?.budgetMicroUsd) {
    return
  }

  response.headers.set('x-workspace-id', spendLimit.workspaceId ?? '')
  response.headers.set(
    'x-workspace-monthly-budget-micro-usd',
    String(spendLimit.budgetMicroUsd),
  )
  response.headers.set(
    'x-workspace-monthly-budget-remaining-micro-usd',
    String(spendLimit.remainingMicroUsd ?? 0),
  )
}

function createGuardrailRuntimeError(input: {
  code: string
  guardrailId: string
  guardrailName: string
  message: string
}) {
  const response = openAIError(
    input.message,
    403,
    input.code,
    'permission_error',
  )
  response.headers.set('x-guardrail-id', input.guardrailId)
  response.headers.set('x-guardrail-name', input.guardrailName)
  return response
}

async function logResponsesContentGuardrailRejection(input: {
  apiKeyId: string
  apiKeyName?: string | null
  appCategories?: Array<string>
  appTitle?: string | null
  appUrl?: string | null
  errorCode?: 'guardrail_content_blocked' | 'guardrail_content_processing_failed'
  model: GatewayModel
  startedAt: number
  userId: string
  workspaceId: string | null
}) {
  const errorCode = input.errorCode ?? 'guardrail_content_blocked'
  const response = openAIError(
    errorCode === 'guardrail_content_blocked'
      ? 'Request blocked by content guardrail.'
      : 'Content guardrail processing failed.',
    403,
    errorCode,
    'permission_error',
  )
  const { logUsageRejectionEvent } = await import('#/lib/usage.server')
  const rejectionEvent = await logUsageRejectionEvent({
    apiKeyId: input.apiKeyId,
    apiKeyName: input.apiKeyName,
    appCategories: input.appCategories,
    appTitle: input.appTitle,
    appUrl: input.appUrl,
    apiType: 'completions',
    errorMessage: errorCode,
    latencyMs: Date.now() - input.startedAt,
    model: input.model.id,
    provider: input.model.provider,
    statusCode: 403,
    userId: input.userId,
    workspaceId: input.workspaceId,
  })
  response.headers.set('x-generation-id', rejectionEvent.id)
  return response
}

function readProviderRequestId(response: Response) {
  return (
    response.headers.get('x-request-id') ??
    response.headers.get('request-id') ??
    undefined
  )
}

function readPositiveInt(input: unknown) {
  return typeof input === 'number' && Number.isInteger(input) && input > 0
    ? input
    : null
}

function readTokenCount(input: unknown) {
  return typeof input === 'number' && Number.isFinite(input)
    ? Math.max(0, input)
    : 0
}

function readObject(input: unknown) {
  return input && typeof input === 'object' && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {}
}

/** The native adapter has one endpoint; unsupported constraints must fail closed. */
export function validateNativeResponsesProviderPolicy(
  body: Record<string, unknown>,
  model: GatewayModel,
): Response | null {
  if (body.provider === undefined || body.provider === null) return null
  if (typeof body.provider !== 'object' || Array.isArray(body.provider)) {
    return openAIError('provider must be an object.', 400, 'invalid_provider', 'invalid_request_error', 'provider')
  }
  const policy = body.provider as Record<string, unknown>
  const supported = new Set(['only', 'ignore', 'order', 'allow_fallbacks', 'allowFallbacks', 'max_price', 'maxPrice'])
  if (Object.keys(policy).some((key) => !supported.has(key))) {
    return openAIError(
      'The native Responses endpoint cannot enforce this provider preference.',
      400, 'unsupported_provider_preferences', 'invalid_request_error', 'provider',
    )
  }
  for (const key of ['only', 'ignore', 'order']) {
    const value = policy[key]
    if (value !== undefined && (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string' || !entry.trim()))) {
      return openAIError('Provider selectors must be arrays of provider names.', 400, 'invalid_provider', 'invalid_request_error', 'provider')
    }
  }
  for (const key of ['allow_fallbacks', 'allowFallbacks']) {
    if (policy[key] !== undefined && typeof policy[key] !== 'boolean') {
      return openAIError('allow_fallbacks must be a boolean.', 400, 'invalid_provider', 'invalid_request_error', 'provider')
    }
  }
  const only = policy.only as string[] | undefined
  const ignore = policy.ignore as string[] | undefined
  const order = policy.order as string[] | undefined
  const matches = (name: string) => name.trim().toLowerCase() === model.provider
  const noFallbacks = policy.allow_fallbacks === false || policy.allowFallbacks === false
  if ((only && only.length > 0 && !only.some(matches)) || ignore?.some(matches) ||
      (noFallbacks && order?.length && !matches(order[0]))) {
    return openAIError('No Responses provider satisfies the requested constraints.', 503, 'no_available_provider')
  }
  // Both public snake_case and gateway camelCase price controls are honored.
  for (const [key, inputKey, outputKey] of [['max_price', 'prompt', 'completion'], ['maxPrice', 'input', 'output']]) {
    const raw = policy[key]
    if (raw === undefined) continue
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return openAIError('Provider price caps must be objects.', 400, 'invalid_provider', 'invalid_request_error', 'provider')
    }
    const price = raw as Record<string, unknown>
    if (Object.entries(price).some(([name, value]) =>
      (name !== inputKey && name !== outputKey) || typeof value !== 'number' || !Number.isFinite(value) || value < 0)) {
      return openAIError('Unsupported or invalid provider price cap.', 400, 'invalid_provider', 'invalid_request_error', 'provider')
    }
    const inputCap = price[inputKey]
    const outputCap = price[outputKey]
    if ((typeof inputCap === 'number' && getModelMaxInputPricePerMillionUsd(model) > inputCap) ||
        (typeof outputCap === 'number' && getModelMaxOutputPricePerMillionUsd(model) > outputCap)) {
      return openAIError('No Responses provider satisfies the price cap.', 503, 'no_available_provider')
    }
  }
  return null
}
