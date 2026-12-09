import { normalizeManagedTextBody } from './sub2api-managed-text-policy.server'
import { eq } from 'drizzle-orm'
import { db } from '#/db'
import { usageEvent } from '#/db/schema'
import type { GatewayModel } from './ai/models'
import { reserveApiKeyTokens, markApiKeyTokenReservationDispatched, finalizeApiKeyTokenReservation } from './api-key-token-limit.server'
import { openAIError, type authenticateInferenceApiRequest } from './openai-compatible'
import { readManagedCoreConfig } from './sub2api-managed-client.server'
import { resolveManagedCoreKey } from './sub2api-managed-account.server'
import { bindBackgroundTasks } from './background-tasks.server'
import { completeManagedUsageRecovery } from './sub2api-managed-usage-recovery.server'
import { assertManagedCoreModelAdvertised } from './ai/runtime-model-sources/sub2api-managed.server'
import { validateManagedCoreInferencePolicy } from './sub2api-managed-inference-policy'
import { assertManagedNativeModelPolicy } from './sub2api-managed-native-policy-evidence'

type Actor = Exclude<Awaited<ReturnType<typeof authenticateInferenceApiRequest>>, Response>

const POSTGRES_INTEGER_MAX = 2_147_483_647

export function readManagedGuardrailAuditCounts(input: {
  guardrailFlagCount?: number
  guardrailRedactionCount?: number
}) {
  const guardrailFlagCount = input.guardrailFlagCount ?? 0
  const guardrailRedactionCount = input.guardrailRedactionCount ?? 0
  if (
    !Number.isInteger(guardrailFlagCount) ||
    guardrailFlagCount < 0 ||
    guardrailFlagCount > POSTGRES_INTEGER_MAX ||
    !Number.isInteger(guardrailRedactionCount) ||
    guardrailRedactionCount < 0 ||
    guardrailRedactionCount > POSTGRES_INTEGER_MAX
  ) {
    throw new Error('managed_core_guardrail_audit_counts_invalid')
  }
  return { guardrailFlagCount, guardrailRedactionCount }
}

/** Native owns the debit. WR stores ONLY the native receipt projection, never
 * estimates a second charge or labels a customer as BYOK to skip accounting. */
export async function handleManagedCoreInference(input: {
  actor: Actor; request: Request; body: Record<string, unknown>; model: GatewayModel;
  endpoint: '/chat/completions' | '/responses'; requestId: string; generationId: string;
  estimatedTokens: number; estimatedCostMicroUsd: number;
  guardrailFlagCount?: number; guardrailRedactionCount?: number;
}): Promise<Response> {
  const body = normalizeManagedTextBody(input.body, new URL(input.request.url).pathname)
  if (body instanceof Response) return body
  // The caller URL alone cannot authorize a different outbound protocol.
  if (process.env.SUB2API_MANAGED_TEXT_ONLY === 'true' && input.endpoint !== '/chat/completions') {
    return openAIError('Only Chat Completions is available under the managed text request policy.',
      400, 'managed_text_unsupported_endpoint')
  }
  const guardrailAuditCounts = readManagedGuardrailAuditCounts(input)
  const config = readManagedCoreConfig()
  if (!config) throw new Error('managed_core_disabled')
  const { actor, model } = input
  const policyRejection = validateManagedCoreInferencePolicy({ ...input, body, config })
  if (policyRejection) return policyRejection
  const { getDataPolicyForUserId } = await import('./data-policy.server')
  const policy = await getDataPolicyForUserId(actor.userId)
  if (policy.zdrOpenAI || policy.zdrNonFrontier || policy.ignoredProviders.includes('openai') ||
      (policy.allowedProviders.length > 0 && !policy.allowedProviders.includes('openai'))) {
    return openAIError('The configured native group cannot prove this account data policy.', 403, 'managed_core_data_policy_unavailable')
  }
  let key: Awaited<ReturnType<typeof resolveManagedCoreKey>>
  try {
    key = await resolveManagedCoreKey({ userId: actor.userId, apiKeyId: actor.apiKeyId }, config)
    await assertManagedCoreModelAdvertised({ apiKey: key.apiKey, config, upstreamModel: model.upstreamModel })
    assertManagedNativeModelPolicy({
      config,
      estimatedCostMicroUsd: input.estimatedCostMicroUsd,
      estimatedTokens: input.estimatedTokens,
      model,
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'managed_core_insufficient_balance') {
      return openAIError('Insufficient credits.', 402, 'insufficient_credits')
    }
    if (error instanceof Error && error.message === 'managed_core_account_debt') {
      return openAIError('This account has an unresolved refunded or disputed balance.', 402, 'managed_core_account_debt')
    }
    if (error instanceof Error && error.message === 'managed_core_model_not_allowed') {
      return openAIError('The requested model is not available for this managed account.', 404,
        'model_not_found', 'invalid_request_error', 'model')
    }
    if (error instanceof Error && ['managed_core_model_catalog_unavailable', 'managed_core_model_catalog_invalid'].includes(error.message)) {
      return openAIError('The managed model allowlist could not be verified.', 503,
        'managed_core_model_catalog_unavailable')
    }
    if (error instanceof Error && error.message === 'managed_core_native_policy_limit_exceeded') {
      return openAIError('This request exceeds the verified native model limits.', 403,
        'managed_core_native_policy_limit_exceeded', 'permission_error')
    }
    if (error instanceof Error && error.message.startsWith('managed_core_native_policy_evidence_')) {
      return openAIError('Current native price and limit evidence is unavailable.', 503,
        'managed_core_native_policy_evidence_unavailable')
    }
    throw error
  }
  const reserved = await reserveApiKeyTokens({
    apiKeyId: actor.apiKeyId, admissionId: input.requestId, generationId: input.generationId,
    requestId: input.requestId, modelId: model.id, estimatedTokens: input.estimatedTokens,
    estimatedCostMicroUsd: input.estimatedCostMicroUsd, isByok: false,
    includeByokUsageInLimits: actor.includeByokUsageInLimits,
  })
  if (!reserved.created) return openAIError('This request was already admitted. Inspect its usage before retrying with another identifier.', 409, 'managed_core_replay')
  try {
    await db.insert(usageEvent).values({
    id: input.generationId, userId: actor.userId, workspaceId: actor.workspaceId,
    apiKeyId: actor.apiKeyId, apiKeyName: actor.apiKeyName, apiType: 'completions',
    model: model.id, provider: model.provider, statusCode: '202',
    costMicroUsd: null, providerRequestId: null,
    nativeInstanceId: config.instanceId, nativeEnvironment: config.environment, nativeOrigin: config.origin,
    nativeUserId: key.coreUserId, nativeKeyId: key.coreKeyId, nativeRequestId: input.requestId,
    streamed: body.stream === true, streamAccountingState: 'pending',
    errorMessage: 'native_receipt_pending',
    ...guardrailAuditCounts,
    })
    await markApiKeyTokenReservationDispatched({ apiKeyId: actor.apiKeyId, requestId: input.requestId })
  } catch (error) {
    await finalizeApiKeyTokenReservation({ requestId: input.requestId, outcome: { dispatched: false, kind: 'failed' } })
    await db.update(usageEvent).set({ costMicroUsd: 0, statusCode: '503', streamAccountingState: 'finalized',
      streamAccountingClosedAt: new Date(), errorMessage: 'native_not_dispatched' }).where(eq(usageEvent.id, input.generationId))
    throw error
  }
  let upstream: Response
  try {
    upstream = await fetch(`${config.origin}/v1${input.endpoint}`, {
      method: 'POST', redirect: 'error',
      signal: AbortSignal.any([input.request.signal, AbortSignal.timeout(120_000)]),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key.apiKey}` },
      body: JSON.stringify({ ...body, model: model.upstreamModel }),
    })
  } catch {
    await db.update(usageEvent).set({ statusCode: '502' }).where(eq(usageEvent.id, input.generationId))
    await finalizeApiKeyTokenReservation({ requestId: input.requestId, outcome: { dispatched: true, kind: 'unknown' } })
    return openAIError('Native request outcome is unknown; check usage before retrying.', 502, 'managed_core_outcome_unknown')
  }
  // Locked native middleware intentionally ignores caller correlation headers.
  // Only its returned identifier can join usage. If headers were lost, leave
  // the request unresolved; never guess from time/model/token counts.
  const nativeId = upstream.headers.get('x-client-request-id')
  await db.update(usageEvent).set({ statusCode: String(upstream.status),
    providerRequestId: nativeId && /^[a-zA-Z0-9._:-]{1,128}$/.test(nativeId) ? `client:${nativeId}` : null,
  }).where(eq(usageEvent.id, input.generationId))
  const reconcile = async () => {
    await completeManagedUsageRecovery({
      config,
      generationId: input.generationId,
      requestId: input.requestId,
    })
  }
  const complete = async () => {
    try { await reconcile() }
    catch { /* Durable pending usage is retained for later reconciliation. */ }
  }
  const headers = new Headers({
    'content-type': upstream.headers.get('content-type') ?? 'application/json',
    'cache-control': 'no-store', 'x-generation-id': input.generationId,
    'x-request-id': input.requestId, 'x-gateway-core': 'sub2api-managed',
  })
  if (!upstream.ok) {
    await upstream.body?.cancel()
    await complete()
    // Native error bodies can contain provider credentials/URLs. Keep only status.
    const error = openAIError(upstream.status === 402 ? 'Insufficient native credits.' : 'Native gateway rejected the request.',
      upstream.status, 'managed_core_request_rejected')
    error.headers.set('x-generation-id', input.generationId)
    return error
  }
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
