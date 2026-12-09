import {
  API_ERROR_CODES,
  apiErrorResponse,
} from '#/lib/http-json'
import { buildDashboardGenerationEvidenceHref } from '#/lib/dashboard-first-success-evidence'
import { recordSupportActionLogForRequest } from '#/lib/support-action-log.server'
import { getGenerationForCurrentUser } from '#/lib/usage.server'

type ChatSupportEvidenceKind = 'failure' | 'first_success'

type ChatSupportEvidenceInput = {
  endpoint?: unknown
  error_code?: unknown
  error_message?: unknown
  first_response_status?: unknown
  has_usage?: unknown
  http_status?: unknown
  model?: unknown
  next_actions?: unknown
  object?: unknown
  provider_blocker_code?: unknown
  provider_failure_kind?: unknown
  provider_recovery_actions?: unknown
  provider_request_id?: unknown
  provider_runtime_status?: unknown
  response_id?: unknown
  response_object?: unknown
  response_streamed?: unknown
  request_cancelled?: unknown
  request_elapsed_ms?: unknown
  request_lifecycle_status?: unknown
  request_phase?: unknown
  retry_attempt?: unknown
  retry_after?: unknown
  retry_available?: unknown
  retryable?: unknown
  retry_prompt_source?: unknown
  retry_resolved_failure_code?: unknown
  room_id?: unknown
  stream_chunk_count?: unknown
  stream_completed?: unknown
  support_kind?: unknown
}

export type ChatSupportEvidenceReceipt = {
  action_log_href: string
  action_log_id: string
  created_at: string
  evidence_kind: ChatSupportEvidenceKind
  model: string
  next_operator_step: string
  object: 'chat_support_evidence_receipt'
  redaction_summary: {
    plaintext_key_removed: true
    redacted_fields: Array<string>
    stores_prompt_or_response_content: false
  }
  support_export_href: string
}

export async function recordChatSupportEvidenceForRequest(
  request: Request,
  body: ChatSupportEvidenceInput,
): Promise<ChatSupportEvidenceReceipt | Response> {
  const parsed = parseChatSupportEvidence(body)

  if (parsed instanceof Response) {
    return parsed
  }

  if (parsed.kind === 'first_success') {
    let generation: Awaited<ReturnType<typeof getGenerationForCurrentUser>>

    try {
      generation = await getGenerationForCurrentUser({
        generationId: parsed.receipt.response_id!,
      })
    } catch (error) {
      if (error instanceof Response) {
        return error
      }

      throw error
    }

    if (!generation) {
      return apiErrorResponse(
        API_ERROR_CODES.invalidRequest,
        'Chat first-success generation was not found for the current user.',
        404,
      )
    }

    if (
      !isVerifiedChatFirstSuccessGeneration(
        generation,
        parsed.receipt.response_id!,
        parsed.receipt.model,
      )
    ) {
      return apiErrorResponse(
        API_ERROR_CODES.invalidRequest,
        'Chat first-success evidence must reference a successful completion for the submitted model.',
        409,
      )
    }
  }

  const actionLog = await recordSupportActionLogForRequest(request, {
    action: parsed.kind === 'first_success'
      ? 'record_chat_first_success_evidence'
      : 'record_chat_failure_recovery',
    applyStatus: 'recorded',
    auditVerificationHref: parsed.auditVerificationHref,
    auditVerificationStatus: parsed.kind === 'first_success' ? 'verified' : 'blocked',
    category: 'api_key_risk',
    dryRun: false,
    evidenceHrefs: parsed.evidenceHrefs,
    missingRequiredEvidenceHrefs: [],
    operatorNote: parsed.operatorNote,
    queueName: 'chat_first_success_support_evidence',
    receipt: parsed.receipt,
    requestItemRank: parsed.kind === 'first_success' ? 1 : 2,
    requiredEvidenceHrefs: parsed.requiredEvidenceHrefs,
    severity: parsed.kind === 'first_success' ? 'info' : 'warning',
    supportAction: parsed.kind === 'first_success'
      ? 'record_chat_first_success_evidence'
      : 'record_chat_failure_recovery',
  })

  if (actionLog instanceof Response) {
    return actionLog
  }

  return {
    action_log_href: `/api/billing/support-tickets?format=support-action-log&support_action=${encodeURIComponent(parsed.receipt.support_action)}#${actionLog.id}`,
    action_log_id: actionLog.id,
    created_at: parsed.receipt.created_at,
    evidence_kind: parsed.kind,
    model: parsed.receipt.model,
    next_operator_step: parsed.receipt.next_operator_step,
    object: 'chat_support_evidence_receipt',
    redaction_summary: {
      plaintext_key_removed: true,
      redacted_fields: ['api_key', 'authorization', 'prompt', 'messages', 'response_content'],
      stores_prompt_or_response_content: false,
    },
    support_export_href: `/api/billing/support-tickets?format=support-action-log&support_action=${encodeURIComponent(parsed.receipt.support_action)}`,
  }
}

function parseChatSupportEvidence(body: ChatSupportEvidenceInput) {
  const kind = readEvidenceKind(body.support_kind, body.object)
  const model = readRequiredText(body.model)
  const roomId = readRequiredText(body.room_id)
  const endpoint = readRequiredText(body.endpoint) ?? '/v1/chat/completions'
  const responseId = readText(body.response_id)

  if (
    !kind ||
    !model ||
    !roomId ||
    endpoint !== '/v1/chat/completions' ||
    (kind === 'first_success' && !responseId)
  ) {
    return apiErrorResponse(
      API_ERROR_CODES.invalidRequest,
      'Chat support evidence must include support_kind, model, room_id, endpoint=/v1/chat/completions, and response_id for first_success.',
      400,
    )
  }

  const createdAt = new Date().toISOString()
  const supportAction =
    kind === 'first_success'
      ? 'record_chat_first_success_evidence'
      : 'record_chat_failure_recovery'
  const generationEvidenceHref = responseId
    ? buildDashboardGenerationEvidenceHref(responseId)
    : null
  const evidenceHrefs =
    kind === 'first_success'
      ? [
          '/chat',
          '/v1/chat/completions',
          `/activity?generation=${encodeURIComponent(responseId ?? '')}`,
          `/billing?generation=${encodeURIComponent(responseId ?? '')}#ledger`,
        ]
      : [
          '/chat',
          '/v1/chat/completions',
          generationEvidenceHref ?? '/api/providers/preflight',
        ]
  const requiredEvidenceHrefs = ['/chat', '/v1/chat/completions']
  const receipt = {
    created_at: createdAt,
    endpoint,
    first_response_status: readFirstResponseStatus(body.first_response_status, kind),
    has_usage: body.has_usage === true,
    http_status: readNumber(body.http_status),
    model,
    next_actions: readNextActions(body.next_actions),
    next_operator_step:
      kind === 'first_success'
        ? 'Attach this redacted Chat first-success receipt to the user support record and verify Activity/Billing evidence before production closeout.'
        : 'Attach this redacted Chat failure recovery receipt, inspect provider preflight, and keep the user ticket open until retry succeeds.',
    object:
      kind === 'first_success'
        ? 'chat_first_success_support_evidence'
        : 'chat_failure_support_evidence',
    provider_blocker_code: readText(body.provider_blocker_code),
    provider_failure_kind: readProviderFailureKind(body.provider_failure_kind),
    provider_recovery_actions: readNextActions(body.provider_recovery_actions),
    provider_request_id: readText(body.provider_request_id),
    provider_runtime_status: readText(body.provider_runtime_status),
    response_id: responseId,
    response_object: readText(body.response_object),
    response_streamed: body.response_streamed === true,
    request_cancelled: body.request_cancelled === true,
    request_elapsed_ms: readNumber(body.request_elapsed_ms),
    request_lifecycle_status: readRequestLifecycleStatus(body.request_lifecycle_status),
    request_phase: readRequestPhase(body.request_phase),
    retry_attempt: readNumber(body.retry_attempt),
    retry_after: readText(body.retry_after),
    retry_available: body.retry_available === true,
    retryable: body.retryable === true,
    retry_prompt_source: readRetryPromptSource(body.retry_prompt_source),
    retry_resolved_failure_code: readText(body.retry_resolved_failure_code),
    room_id: roomId,
    stream_chunk_count: readNumber(body.stream_chunk_count),
    stream_completed: body.stream_completed === true,
    support_action: supportAction,
    support_kind: kind,
  }

  return {
    auditVerificationHref: kind === 'first_success'
      ? receipt.response_id
        ? `/activity?generation=${encodeURIComponent(receipt.response_id)}`
        : '/activity'
      : generationEvidenceHref ?? '/api/providers/preflight',
    evidenceHrefs,
    kind,
    operatorNote:
      kind === 'first_success'
        ? `Chat recorded a first successful /v1/chat/completions receipt with provider status ${receipt.provider_runtime_status ?? 'unknown'}, lifecycle status ${receipt.request_lifecycle_status ?? 'unknown'}, streamed=${receipt.response_streamed ? 'true' : 'false'}, chunks=${receipt.stream_chunk_count ?? 0}, elapsed ${receipt.request_elapsed_ms ?? 0}ms, and retry attempt ${receipt.retry_attempt ?? 0} without storing prompt, response text, or API key material.`
        : `Chat recorded a failed /v1/chat/completions recovery receipt for ${readText(body.error_code) ?? 'unknown_error'} with provider failure ${receipt.provider_failure_kind ?? 'none'}, provider request ${receipt.provider_request_id ?? 'none'}, retry_after=${receipt.retry_after ?? 'none'}, retryable=${receipt.retryable ? 'true' : 'false'}, provider blocker ${receipt.provider_blocker_code ?? 'none'}, provider status ${receipt.provider_runtime_status ?? 'unknown'}, lifecycle status ${receipt.request_lifecycle_status ?? 'unknown'}, streamed=${receipt.response_streamed ? 'true' : 'false'}, and request_cancelled=${receipt.request_cancelled ? 'true' : 'false'} without storing prompt, response text, or API key material.`,
    receipt,
    requiredEvidenceHrefs,
  }
}

export function isVerifiedChatFirstSuccessGeneration(
  generation: Awaited<ReturnType<typeof getGenerationForCurrentUser>>,
  expectedGenerationId: string,
  expectedModel: string,
) {
  if (!generation) {
    return false
  }

  const fact = generation.data
  const statusCode = Number(fact.status_code)

  return (
    fact.id === expectedGenerationId &&
    fact.api_type === 'completions' &&
    fact.model === expectedModel &&
    Boolean(fact.provider) &&
    fact.status === 'success' &&
    Number.isFinite(statusCode) &&
    statusCode >= 200 &&
    statusCode < 300 &&
    fact.error === null &&
    fact.cancelled === false &&
    fact.finish_reason !== 'error' &&
    (
      fact.tokens_total > 0 ||
      Boolean(fact.provider_request_id) ||
      Boolean(fact.response_cache_source_id)
    )
  )
}

function readEvidenceKind(
  supportKind: unknown,
  object: unknown,
): ChatSupportEvidenceKind | null {
  if (supportKind === 'first_success' || supportKind === 'failure') {
    return supportKind
  }

  if (object === 'chat_failure_recovery') {
    return 'failure'
  }

  if (object === 'chat.completion' || object === 'chat_first_success_evidence') {
    return 'first_success'
  }

  return null
}

function readRequiredText(value: unknown) {
  const text = readText(value)
  return text && text.length <= 240 ? text : null
}

function readText(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function readNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(value)
    : null
}

function readProviderFailureKind(value: unknown) {
  return value === 'payment_required' ||
    value === 'provider_quota' ||
    value === 'rate_limit'
    ? value
    : null
}

function readFirstResponseStatus(
  value: unknown,
  kind: ChatSupportEvidenceKind,
) {
  if (value === 'success' || value === 'blocked') {
    return value
  }

  return kind === 'first_success' ? 'success' : 'blocked'
}

function readRetryPromptSource(value: unknown) {
  return value === 'last_user_message' ? value : null
}

function readRequestLifecycleStatus(value: unknown) {
  return value === 'running' ||
    value === 'completed' ||
    value === 'blocked' ||
    value === 'cancelled'
    ? value
    : null
}

function readRequestPhase(value: unknown) {
  return value === 'preparing' ||
    value === 'calling_gateway' ||
    value === 'waiting_provider' ||
    value === 'finalizing' ||
    value === 'completed' ||
    value === 'blocked' ||
    value === 'cancelled'
    ? value
    : null
}

function readNextActions(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return null
      }

      const record = item as Record<string, unknown>
      const href = readText(record.href)
      const label = readText(record.label)

      return href && label ? { href, label } : null
    })
    .filter((item): item is { href: string; label: string } => item !== null)
    .slice(0, 6)
}
