import { createHash, randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { db } from '#/db'
import { usageEvent } from '#/db/schema'
import { bindBackgroundTasks } from '#/lib/background-tasks.server'
import {
  ApiKeyNoLongerAuthorizedError,
  ApiKeyTokenLimitExceededError,
  ApiKeyTokenReservationConflictError,
  applyApiKeyTokenLimitHeaders,
  finalizeApiKeyTokenReservation,
  markApiKeyTokenReservationDispatched,
  reserveApiKeyTokens,
} from '#/lib/api-key-token-limit.server'
import { createInferenceAdmissionErrorResponse, InferenceAdmissionLimitError } from '#/lib/inference-admission.server'
import { openAIError, type authenticateInferenceApiRequest } from '#/lib/openai-compatible'
import { resolveManagedCoreKey } from '#/lib/sub2api-managed-account.server'
import { readManagedCoreConfig } from '#/lib/sub2api-managed-client.server'
import { readManagedImageModels } from '#/lib/sub2api-managed-image-config'
import { completeManagedUsageRecovery } from '#/lib/sub2api-managed-usage-recovery.server'

type Actor = Exclude<Awaited<ReturnType<typeof authenticateInferenceApiRequest>>, Response>

export async function handleManagedCoreImageGeneration(input: {
  actor: Actor
  body: Record<string, unknown>
  request: Request
}): Promise<Response | null> {
  let config: NonNullable<ReturnType<typeof readManagedCoreConfig>>
  let models: ReturnType<typeof readManagedImageModels>
  try {
    const configured = readManagedCoreConfig()
    if (!configured) return null
    config = configured
    models = readManagedImageModels()
  } catch {
    return openAIError('Managed image generation is temporarily unavailable.', 503,
      'managed_core_image_not_configured')
  }
  if (!models.length) return null
  const requestedModel = typeof input.body.model === 'string' ? input.body.model.trim() : ''
  const model = models.find(candidate => candidate.id === requestedModel || candidate.upstreamModel === requestedModel)
  if (!model) return openAIError('The requested image model is not enabled for this managed gateway.', 404,
    'model_not_found', 'invalid_request_error', 'model')
  const imageCount = input.body.n === undefined ? 1 : input.body.n
  const imageSize = typeof input.body.size === 'string' ? input.body.size : ''
  const imageQuality = input.body.quality === undefined ? 'auto' : input.body.quality
  if (typeof imageCount !== 'number' || !Number.isSafeInteger(imageCount) || imageCount < 1 ||
      imageCount > model.maxImages) {
    return openAIError(`This managed image model allows at most ${model.maxImages} images per request.`, 400,
      'managed_core_image_count_not_allowed', 'invalid_request_error', 'n')
  }
  if (!model.allowedSizes.includes(imageSize)) {
    return openAIError('The requested image size is not enabled for this managed model.', 400,
      'managed_core_image_size_not_allowed', 'invalid_request_error', 'size')
  }
  if (typeof imageQuality !== 'string' || !model.allowedQualities.includes(imageQuality)) {
    return openAIError('The requested image quality is not enabled for this managed model.', 400,
      'managed_core_image_quality_not_allowed', 'invalid_request_error', 'quality')
  }
  if (input.body.provider !== undefined) {
    return openAIError('Managed image requests use the configured native group and do not accept routing overrides.', 400,
      'managed_core_unsupported_routing', 'invalid_request_error', 'provider')
  }

  const { getDataPolicyForUserId } = await import('#/lib/data-policy.server')
  const policy = await getDataPolicyForUserId(input.actor.userId)
  if (policy.zdrOpenAI || policy.zdrNonFrontier || policy.ignoredProviders.includes('openai') ||
      (policy.allowedProviders.length > 0 && !policy.allowedProviders.includes('openai'))) {
    return openAIError('The configured native group cannot prove this account data policy.', 403,
      'managed_core_data_policy_unavailable')
  }

  const identity = imageBillingIdentity(input.request, input.actor.apiKeyId)
  if (identity instanceof Response) return identity
  let reservation
  try {
    reservation = await reserveApiKeyTokens({ apiKeyId: input.actor.apiKeyId,
      admissionId: identity.requestId, generationId: identity.generationId,
      requestId: identity.requestId, modelId: model.id, estimatedTokens: 1,
      estimatedCostMicroUsd: model.maxCostMicroUsd, isByok: false,
      includeByokUsageInLimits: input.actor.includeByokUsageInLimits })
  } catch (error) {
    if (error instanceof InferenceAdmissionLimitError) return createInferenceAdmissionErrorResponse(error)
    if (error instanceof ApiKeyTokenLimitExceededError) {
      const response = openAIError(error.message, 429, error.code, 'rate_limit_error')
      applyApiKeyTokenLimitHeaders(response, error)
      return response
    }
    if (error instanceof ApiKeyNoLongerAuthorizedError) {
      return openAIError('API key is no longer authorized.', 403, error.code, 'permission_error')
    }
    if (error instanceof ApiKeyTokenReservationConflictError) {
      return openAIError('This image request conflicts with an existing admission.', 409, error.code)
    }
    throw error
  }
  if (!reservation.created) {
    return openAIError('This image request was already admitted. Inspect usage before retrying.', 409,
      'managed_core_replay')
  }

  let key: Awaited<ReturnType<typeof resolveManagedCoreKey>>
  try {
    key = await resolveManagedCoreKey({ userId: input.actor.userId, apiKeyId: input.actor.apiKeyId }, config)
    await db.insert(usageEvent).values({
      id: identity.generationId, userId: input.actor.userId, workspaceId: input.actor.workspaceId,
      apiKeyId: input.actor.apiKeyId, apiKeyName: input.actor.apiKeyName, apiType: 'images',
      model: model.id, provider: 'openai', statusCode: '202', costMicroUsd: null,
      nativeInstanceId: config.instanceId, nativeEnvironment: config.environment, nativeOrigin: config.origin,
      nativeUserId: key.coreUserId, nativeKeyId: key.coreKeyId, nativeRequestId: identity.requestId,
      streamed: input.body.stream === true, streamAccountingState: 'pending', errorMessage: 'native_receipt_pending',
    })
    await markApiKeyTokenReservationDispatched({ apiKeyId: input.actor.apiKeyId, requestId: identity.requestId })
  } catch (error) {
    await finalizeApiKeyTokenReservation({ requestId: identity.requestId, outcome: { dispatched: false, kind: 'failed' } })
    await db.update(usageEvent).set({ costMicroUsd: 0, statusCode: '503', streamAccountingState: 'finalized',
      streamAccountingClosedAt: new Date(), errorMessage: 'native_not_dispatched' })
      .where(eq(usageEvent.id, identity.generationId))
    if (error instanceof Error && error.message === 'managed_core_account_debt') {
      return openAIError('This account has an unresolved refunded or disputed balance.', 402, 'managed_core_account_debt')
    }
    throw error
  }

  let upstream: Response
  try {
    const headers: Record<string, string> = { 'content-type': 'application/json', authorization: `Bearer ${key.apiKey}` }
    const idempotencyKey = input.request.headers.get('idempotency-key')
    if (idempotencyKey) headers['idempotency-key'] = idempotencyKey
    upstream = await fetch(`${config.origin}/v1/images/generations`, {
      method: 'POST', redirect: 'error', headers,
      signal: AbortSignal.any([input.request.signal, AbortSignal.timeout(180_000)]),
      body: JSON.stringify({ ...input.body, model: model.upstreamModel, provider: undefined }),
    })
  } catch {
    await db.update(usageEvent).set({ statusCode: '502' }).where(eq(usageEvent.id, identity.generationId))
    await finalizeApiKeyTokenReservation({ requestId: identity.requestId, outcome: { dispatched: true, kind: 'unknown' } })
    return openAIError('Native image request outcome is unknown; check usage before retrying.', 502,
      'managed_core_outcome_unknown')
  }

  const nativeId = upstream.headers.get('x-client-request-id')
  await db.update(usageEvent).set({ statusCode: String(upstream.status),
    providerRequestId: nativeId && /^[a-zA-Z0-9._:-]{1,128}$/.test(nativeId) ? `client:${nativeId}` : null,
  }).where(eq(usageEvent.id, identity.generationId))
  const complete = async () => {
    try {
      await completeManagedUsageRecovery({
        config,
        generationId: identity.generationId,
        requestId: identity.requestId,
      })
    } catch { /* Durable pending evidence is retried by managed recovery. */ }
  }
  if (!upstream.ok) {
    await upstream.body?.cancel(); await complete()
    const response = openAIError(upstream.status === 402 ? 'Insufficient native credits.' : 'Native gateway rejected the image request.',
      upstream.status, 'managed_core_request_rejected')
    response.headers.set('x-generation-id', identity.generationId)
    return response
  }
  const headers = new Headers({
    'content-type': upstream.headers.get('content-type') ?? 'application/json',
    'cache-control': 'no-store', 'x-generation-id': identity.generationId,
    'x-request-id': identity.requestId, 'x-gateway-core': 'sub2api-managed',
  })
  if (!upstream.body) { await complete(); return new Response(null, { status: upstream.status, headers }) }
  const reader = upstream.body.getReader()
  return new Response(new ReadableStream<Uint8Array>({
    pull: bindBackgroundTasks(async controller => {
      try {
        const next = await reader.read()
        if (!next.done) { controller.enqueue(next.value); return }
        await complete(); controller.close()
      } catch (error) { await complete(); controller.error(error) }
    }),
    cancel: bindBackgroundTasks(async reason => { await reader.cancel(reason); await complete() }),
  }), { status: upstream.status, headers })
}

function imageBillingIdentity(request: Request, apiKeyId: string) {
  const value = request.headers.get('idempotency-key')
  if (value === null) return { requestId: randomUUID(), generationId: randomUUID() }
  if (!/^[\x21-\x7e]{1,255}$/.test(value)) {
    return openAIError('Idempotency-Key must contain 1 to 255 visible ASCII characters.', 400,
      'invalid_idempotency_key', 'invalid_request_error')
  }
  const digest = createHash('sha256').update(`managed-image:v1\0${apiKeyId}\0${value}`).digest('hex')
  return { requestId: `imgreq_${digest.slice(0, 32)}`, generationId: `imggen_${digest.slice(32)}` }
}
