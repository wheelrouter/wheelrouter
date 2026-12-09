import {
  estimateModelCostMicroUsd,
  findGatewayModel,
  type GatewayModel,
} from '#/lib/ai/models'
import { readAppAttributionFromRequest } from '#/lib/gateway-core/app-attribution'
import { transformChatStreamToTextCompletion } from '#/lib/gateway-core/text-completion-stream'
import {
  authenticateInferenceApiRequest,
  openAIError,
} from '#/lib/openai-compatible'
import type {
  ApiKeySpendLimit,
  LogUsageEventInput,
  WorkspaceSpendLimit,
} from '#/lib/usage.server'

export async function handleTextCompletionRequest(request: Request) {
  const startedAt = Date.now()
  const appAttribution = readAppAttributionFromRequest(request)
  const authResult = await authenticateInferenceApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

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

  const requestBody = body as Record<string, unknown>

  const isStreaming = requestBody.stream === true

  let prompt = readPrompt(requestBody.prompt)

  if (!prompt) {
    return openAIError('Missing prompt.', 400, 'missing_prompt')
  }

  const model = findGatewayModel(requestBody.model)

  if (!model) {
    return openAIError(
      'The requested model is not available on this gateway.',
      400,
      'model_not_found',
    )
  }

  if (
    authResult.allowedModels.length > 0 &&
    !authResult.allowedModels.includes(model.id)
  ) {
    return openAIError(
      'This API key is not allowed to use the requested model.',
      403,
      'model_not_allowed',
      'permission_error',
    )
  }

  const {
    applyLimitHeaders,
    getApiKeyRateLimit,
    getApiKeySpendLimit,
    getUsageQuotaForUser,
    getWorkspaceSpendLimit,
  } = await import('#/lib/usage.server')
  const [quota, rateLimit, spendLimit, workspaceSpendLimit] = await Promise.all(
    [
      getUsageQuotaForUser(authResult.userId),
      getApiKeyRateLimit(authResult.apiKeyId, authResult.requestsPerMinute),
      getApiKeySpendLimit(
        authResult.apiKeyId,
        authResult.monthlyBudgetMicroUsd,
        authResult.budgetResetInterval,
        authResult.includeByokUsageInLimits,
      ),
      getWorkspaceSpendLimit({
        workspaceId: authResult.workspaceId,
      }),
    ],
  )

  if (!rateLimit.allowed) {
    const response = openAIError(
      `API key rate limit exceeded. Limit is ${rateLimit.limit} requests per minute.`,
      429,
      'rate_limit_exceeded',
      'rate_limit_error',
    )
    applyLimitHeaders(response, { quota, rateLimit })
    return response
  }

  if (!quota.allowed) {
    const response = openAIError(
      quota.reason === 'daily_request_limit'
        ? 'Daily request limit exceeded.'
        : 'Monthly estimated cost limit exceeded.',
      429,
      quota.reason ?? 'quota_exceeded',
      'rate_limit_error',
    )
    applyLimitHeaders(response, { quota, rateLimit })
    return response
  }

  const estimatedMaxCompletionTokens = readRequestedMaxTokens(requestBody)
  const estimatedMaxCostMicroUsd = estimateModelCostMicroUsd({
    completionTokens: estimatedMaxCompletionTokens,
    model,
    promptTokens: 0,
  })

  const { evaluateOpenRouterGuardrailsForRequest } =
    await import('#/lib/guardrails.server')
  const guardrailDecision = await evaluateOpenRouterGuardrailsForRequest({
    apiKeyHash: authResult.apiKeyHash,
    estimatedCostMicroUsd: estimatedMaxCostMicroUsd,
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
    applyLimitHeaders(response, { quota, rateLimit })
    response.headers.set('x-generation-id', rejectionEvent.id)
    return response
  }

  let guardrailFlagCount = 0
  let guardrailRedactionCount = 0
  const promptTexts = [prompt]
  const guardrailInputText = prompt
  const {
    countOpenRouterGuardrailFlagsForRequest,
    evaluateOpenRouterGuardrailContentForRequest,
    redactOpenRouterGuardrailContentForRequest,
  } = await import('#/lib/guardrails.server')
  let contentGuardrailRejected =
    guardrailInputText.length > MAX_GUARDRAIL_INPUT_CHARS
  if (!contentGuardrailRejected) {
    try {
      const contentDecision =
        await evaluateOpenRouterGuardrailContentForRequest({
          apiKeyHash: authResult.apiKeyHash,
          inputText: guardrailInputText,
          userId: authResult.userId,
        })

      contentGuardrailRejected = Boolean(contentDecision)
      if (!contentGuardrailRejected) {
        guardrailFlagCount = await countOpenRouterGuardrailFlagsForRequest({
          apiKeyHash: authResult.apiKeyHash,
          inputText: guardrailInputText,
          userId: authResult.userId,
        })
        const redaction = await redactOpenRouterGuardrailContentForRequest({
          apiKeyHash: authResult.apiKeyHash,
          inputTexts: promptTexts,
          userId: authResult.userId,
        })

        if (!isCoherentPromptRedaction(redaction, prompt)) {
          contentGuardrailRejected = true
        } else {
          guardrailRedactionCount = redaction.redactionCount
          if (redaction.changed) {
            prompt = redaction.texts[0]!
          }
        }
      }
    } catch {
      contentGuardrailRejected = true
    }
  }

  if (contentGuardrailRejected) {
    const response = createContentGuardrailRuntimeError()
    const { logUsageRejectionEvent } = await import('#/lib/usage.server')
    const rejectionEvent = await logUsageRejectionEvent({
      apiKeyId: authResult.apiKeyId,
      apiKeyName: authResult.apiKeyName,
      appCategories: appAttribution.appCategories,
      appTitle: appAttribution.appTitle,
      appUrl: appAttribution.appUrl,
      apiType: 'completions',
      errorMessage: 'guardrail_content_blocked',
      latencyMs: Date.now() - startedAt,
      model: model.id,
      provider: model.provider,
      statusCode: 403,
      userId: authResult.userId,
      workspaceId: authResult.workspaceId,
    })
    applyLimitHeaders(response, { quota, rateLimit })
    response.headers.set('x-generation-id', rejectionEvent.id)
    return response
  }

  if (
    spendLimit.budgetMicroUsd !== null &&
    spendLimit.remainingMicroUsd !== null &&
    estimatedMaxCostMicroUsd > spendLimit.remainingMicroUsd
  ) {
    const response = openAIError(
      'API key monthly budget exceeded.',
      429,
      'key_monthly_budget_exceeded',
      'rate_limit_error',
    )
    applyLimitHeaders(response, { quota, rateLimit })
    applySpendLimitHeaders(response, spendLimit)
    return response
  }

  if (
    workspaceSpendLimit.budgetMicroUsd !== null &&
    workspaceSpendLimit.remainingMicroUsd !== null &&
    (workspaceSpendLimit.allowed === false ||
      estimatedMaxCostMicroUsd > workspaceSpendLimit.remainingMicroUsd)
  ) {
    const { logUsageRejectionEvent } = await import('#/lib/usage.server')
    const response = openAIError(
      'Workspace monthly budget exceeded.',
      429,
      'workspace_monthly_budget_exceeded',
      'rate_limit_error',
    )
    const rejectionEvent = await logUsageRejectionEvent({
      apiKeyId: authResult.apiKeyId,
      apiKeyName: authResult.apiKeyName,
      appCategories: appAttribution.appCategories,
      appTitle: appAttribution.appTitle,
      appUrl: appAttribution.appUrl,
      apiType: 'completions',
      errorMessage: 'workspace_monthly_budget_exceeded',
      latencyMs: Date.now() - startedAt,
      model: model.id,
      provider: model.provider,
      statusCode: 429,
      userId: authResult.userId,
      workspaceId: authResult.workspaceId,
    })
    applyLimitHeaders(response, { quota, rateLimit })
    applyWorkspaceSpendLimitHeaders(response, workspaceSpendLimit)
    response.headers.set('x-generation-id', rejectionEvent.id)
    return response
  }

  const { hasSufficientCredits } = await import('#/lib/credits.server')
  const creditCheck = await hasSufficientCredits(
    authResult.userId,
    estimatedMaxCostMicroUsd,
  )

  if (!creditCheck.allowed) {
    const response = openAIError(
      'Insufficient credits.',
      402,
      'insufficient_credits',
      'billing_error',
    )
    applyLimitHeaders(response, { quota, rateLimit })
    response.headers.set(
      'x-credits-balance-micro-usd',
      String(creditCheck.balanceMicroUsd),
    )
    return response
  }

  const { handleChatCompletion } =
    await import('#/lib/ai/chat-completions.server')
  const chatResponse = await handleChatCompletion(
    toChatCompletionBody(requestBody, model, prompt),
    {
      apiKeyHash: authResult.apiKeyHash,
      signal: request.signal,
      userId: authResult.userId,
      workspaceId: authResult.workspaceId,
    },
  )
  let textResponse = isStreaming
    ? transformChatStreamToTextCompletion(chatResponse, request.signal)
    : await toTextCompletionResponse(chatResponse)
  const shouldFinalizeStreamingUsage =
    isStreaming && textResponse.ok && Boolean(textResponse.body)
  const usage = isStreaming
    ? {}
    : await readUsageFromResponse(textResponse.clone())
  const finishReason = isStreaming
    ? null
    : await readFinishReason(textResponse.clone())

  const costMicroUsd = isStreaming
    ? 0
    : estimateModelCostMicroUsd({
        completionTokens: usage.completionTokens,
        model,
        promptTokens: usage.promptTokens,
      })
  const isByok = textResponse.headers.get('x-gateway-byok') === 'true'
  const { findDeveloperAppForAttribution } = await import('#/lib/apps.server')
  const registeredApp = await findDeveloperAppForAttribution({
    appUrl: appAttribution.appUrl,
    userId: authResult.userId,
  })
  const { logUsageEvent } = await import('#/lib/usage.server')
  const usageInput: LogUsageEventInput = {
    apiKeyId: authResult.apiKeyId,
    apiKeyName: authResult.apiKeyName,
    appCategories: appAttribution.appCategories,
    appId: registeredApp?.id,
    appTitle:
      appAttribution.appTitle ?? registeredApp?.appTitle ?? registeredApp?.name,
    appUrl: appAttribution.appUrl,
    byokCredentialId: readByokCredentialId(textResponse),
    completionTokens: usage.completionTokens,
    costMicroUsd,
    errorMessage: usage.errorMessage,
    finishReason,
    guardrailFlagCount,
    guardrailRedactionCount,
    latencyMs: Date.now() - startedAt,
    model: model.id,
    promptTokens: usage.promptTokens,
    provider: readGatewayProvider(textResponse) ?? model.provider,
    providerRequestId: readProviderRequestId(textResponse),
    isByok,
    statusCode: textResponse.status,
    streamed: isStreaming,
    streamAccountingClosedAt:
      isStreaming && !shouldFinalizeStreamingUsage ? new Date() : null,
    streamAccountingState: isStreaming
      ? shouldFinalizeStreamingUsage
        ? 'pending'
        : 'finalized'
      : null,
    totalTokens: usage.totalTokens,
    userId: authResult.userId,
    workspaceId: authResult.workspaceId,
  }
  let usageEvent
  if (!isStreaming && textResponse.ok && costMicroUsd > 0 && !isByok) {
    const { settleNonStreamingUsageBilling } =
      await import('#/lib/credits.server')
    const settlement = await settleNonStreamingUsageBilling({
      amountMicroUsd: costMicroUsd,
      description: `Text completion usage for ${model.id}`,
      usage: usageInput,
    })
    usageEvent = settlement.usageEvent
    textResponse.headers.set(
      'x-credits-balance-micro-usd',
      String(settlement.wallet!.balanceMicroUsd),
    )
  } else {
    usageEvent = await logUsageEvent(usageInput)
  }

  textResponse.headers.set('x-generation-id', usageEvent.id)

  if (shouldFinalizeStreamingUsage) {
    const { attachStreamingUsageFinalizer } =
      await import('#/lib/ai/chat-completions-api.server')
    textResponse = attachStreamingUsageFinalizer(textResponse, {
      apiKeyHash: authResult.apiKeyHash,
      apiKeyName: authResult.apiKeyName,
      generationId: usageEvent.id,
      isByok,
      model,
      provider: readGatewayProvider(textResponse) ?? model.provider,
      startedAt,
      statusCode: textResponse.status,
      userId: authResult.userId,
      workspaceId: authResult.workspaceId,
    })
  }

  applyLimitHeaders(textResponse, { quota, rateLimit })
  applySpendLimitHeaders(textResponse, spendLimit)
  applyWorkspaceSpendLimitHeaders(textResponse, workspaceSpendLimit)

  return textResponse
}

export function toChatCompletionBody(
  body: Record<string, unknown>,
  model: GatewayModel,
  prompt: string,
) {
  const chatBody = { ...body }
  delete chatBody.prompt
  delete chatBody.suffix
  delete chatBody.best_of
  delete chatBody.echo
  delete chatBody.logprobs

  // Legacy completions are represented as a single user message so the existing
  // OpenAI-compatible provider adapters, routing policy, metering, and fallback
  // behavior stay shared with chat completions.
  return {
    ...chatBody,
    messages: [{ role: 'user', content: prompt }],
    model: model.id,
    stream: body.stream === true,
  }
}

async function toTextCompletionResponse(response: Response) {
  const headers = new Headers(response.headers)
  headers.set('content-type', 'application/json')

  if (!response.ok) {
    return new Response(response.body, {
      headers,
      status: response.status,
      statusText: response.statusText,
    })
  }

  const json = (await response.json()) as {
    choices?: Array<{
      finish_reason?: string | null
      index?: number
      message?: { content?: string | null }
    }>
    created?: number
    id?: string
    model?: string
    usage?: unknown
  }

  return Response.json(
    {
      id: json.id ?? `cmpl_${crypto.randomUUID()}`,
      object: 'text_completion',
      created: json.created ?? Math.floor(Date.now() / 1000),
      model: json.model,
      choices: (json.choices ?? []).map((choice, index) => ({
        finish_reason: choice.finish_reason ?? null,
        index: choice.index ?? index,
        logprobs: null,
        text: choice.message?.content ?? '',
      })),
      usage: json.usage,
    },
    {
      headers,
      status: response.status,
      statusText: response.statusText,
    },
  )
}

async function readUsageFromResponse(response: Response) {
  const contentType = response.headers.get('content-type')

  if (!contentType?.includes('application/json')) {
    return {}
  }

  try {
    const json = (await response.json()) as {
      error?: { message?: string }
      usage?: {
        completion_tokens?: number
        prompt_tokens?: number
        total_tokens?: number
      }
    }

    return {
      completionTokens: readTokenCount(json.usage?.completion_tokens),
      errorMessage: response.ok ? undefined : json.error?.message,
      promptTokens: readTokenCount(json.usage?.prompt_tokens),
      totalTokens: readTokenCount(json.usage?.total_tokens),
    }
  } catch {
    return {}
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

function createContentGuardrailRuntimeError() {
  return openAIError(
    'Request blocked by a content guardrail.',
    403,
    'guardrail_content_blocked',
    'permission_error',
  )
}

function readGatewayProvider(response: Response) {
  return response.headers.get('x-gateway-provider') ?? undefined
}

function readByokCredentialId(response: Response) {
  return response.headers.get('x-gateway-byok-credential-id')
}

function readProviderRequestId(response: Response) {
  return (
    response.headers.get('x-request-id') ??
    response.headers.get('request-id') ??
    response.headers.get('anthropic-request-id') ??
    undefined
  )
}

async function readFinishReason(response: Response) {
  if (!response.headers.get('content-type')?.includes('application/json')) {
    return null
  }

  try {
    const json = (await response.json()) as {
      choices?: Array<{ finish_reason?: unknown }>
    }
    const finishReason = json.choices?.[0]?.finish_reason
    return typeof finishReason === 'string' ? finishReason : null
  } catch {
    return null
  }
}

function readPrompt(input: unknown) {
  if (typeof input === 'string') {
    return input
  }

  if (Array.isArray(input) && typeof input[0] === 'string') {
    return input[0]
  }

  return null
}

const MAX_GUARDRAIL_INPUT_CHARS = 65_536

function isCoherentPromptRedaction(
  input: unknown,
  originalPrompt: string,
): input is {
  changed: boolean
  redactionCount: number
  texts: ReadonlyArray<string>
} {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return false
  }
  const result = input as Record<string, unknown>
  if (
    typeof result.changed !== 'boolean' ||
    !Number.isSafeInteger(result.redactionCount) ||
    (result.redactionCount as number) < 0 ||
    !Array.isArray(result.texts) ||
    result.texts.length !== 1 ||
    typeof result.texts[0] !== 'string' ||
    result.texts[0].length > MAX_GUARDRAIL_INPUT_CHARS
  ) {
    return false
  }

  const actuallyChanged = result.texts[0] !== originalPrompt
  return (
    result.changed === actuallyChanged &&
    (actuallyChanged
      ? (result.redactionCount as number) > 0
      : result.redactionCount === 0)
  )
}

function readRequestedMaxTokens(body: Record<string, unknown>) {
  const maxTokens = body.max_tokens ?? body.max_completion_tokens

  return typeof maxTokens === 'number' && Number.isFinite(maxTokens)
    ? Math.max(1, Math.round(maxTokens))
    : 1024
}

function readTokenCount(input: unknown) {
  return typeof input === 'number' && Number.isFinite(input)
    ? Math.max(0, Math.round(input))
    : undefined
}
