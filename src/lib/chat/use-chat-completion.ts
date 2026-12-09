import { buildChatRequestMessages, buildOptionalSamplingParams } from '#/lib/chat/request-messages'
import { modelInstanceKey } from './model-instances'
import { readChatMessageMetadata } from './message-metadata'
import { useCallback, useEffect, useRef, useState } from 'react'

import { AUTO_ROUTER_MODEL, type GatewayModel } from '#/lib/ai/models'
import {
  classifyProviderFailureRecovery,
  type ProviderFailureKind,
} from '#/lib/first-call-recovery'
import type { ChatMessage, ChatRoom } from '#/lib/chat/use-chat-rooms'
import type { AdvancedParams } from '#/lib/chat/use-advanced-params'
import {
  buildChatFirstSuccessDashboardHref,
  readChatFirstSuccessGenerationId,
} from '#/lib/dashboard-first-success-evidence'
import {
  normalizeChatToolCalls,
  type ChatToolCall,
} from '#/lib/chat/tool-calls'
import {
  ChatAttachmentError,
  validateChatAttachmentsForModel,
  type ChatAttachment,
} from '#/lib/chat/chat-attachments'

export type { ChatToolCall } from '#/lib/chat/tool-calls'

export type ChatGatewayModel = GatewayModel & { instanceId?: string }

const chatFirstSuccessEvidenceStorageKey = 'ai-gateway-chat-first-success-evidence'
const chatFailureRecoveryStorageKey = 'ai-gateway-chat-failure-recovery'

export function chatCompletionStorageKeyForScope(
  kind: 'evidence' | 'failure',
  userId: string,
  workspaceId?: string,
) {
  const prefix =
    kind === 'evidence'
      ? chatFirstSuccessEvidenceStorageKey
      : chatFailureRecoveryStorageKey
  return `${prefix}:v2:${encodeURIComponent(userId)}:${workspaceId ? encodeURIComponent(workspaceId) : 'default'}`
}

export type ChatCompletionResponse = {
  choices?: Array<{
    message?: {
      content?: string | null
      role?: string
      tool_calls?: unknown
    }
  }>
  error?: {
    code?: string
    message?: string
    metadata?: {
      error_type?: string
    }
    type?: string
  }
  id?: string
  object?: string
  usage?: unknown
}

export type ChatCompletionStreamChunk = {
  choices?: Array<{
    delta?: {
      content?: string
      role?: string
      tool_calls?: Array<{
        function?: {
          arguments?: string
          name?: string
        }
        id?: string
        index?: number
        type?: string
      }>
    }
    finish_reason?: string | null
    index?: number
  }>
  id?: string
  object?: string
  error?: {
    code?: number | string
    message?: string
    metadata?: {
      error_type?: string
    }
  }
  usage?: unknown
}

export type ChatStreamError = {
  code: string
  message: string
  status_code: number | null
}

export type ChatStreamDiagnostics = {
  received_bytes: number
  data_event_count: number
  parsed_json_count: number
  done_received: boolean
  content_type: 'text/event-stream' | 'application/json' | 'text/plain' | 'text/html' | 'other' | null
  content_encoding: 'identity' | 'gzip' | 'br' | 'deflate' | 'zstd' | 'other' | null
  transport_error: 'read_failed' | 'aborted' | null
}

export type ChatStreamReadResult = {
  chunk_count: number
  completed: boolean
  content: string
  response_id: string | null
  stream_error: ChatStreamError | null
  stream_diagnostics?: ChatStreamDiagnostics
  tool_calls: Array<ChatToolCall>
  usage: unknown
}

export type ChatStreamValidationResult =
  | { generation_id: string | null; ok: true }
  | {
      code: string
      message: string
      ok: false
    }

class ChatStreamResponseError extends Error {
  constructor(
    readonly validation: Extract<ChatStreamValidationResult, { ok: false }>,
    readonly result: ChatStreamReadResult,
  ) {
    super(validation.message)
    this.name = 'ChatStreamResponseError'
  }
}

export type ChatFailureKind =
  | 'api_key_invalid'
  | 'model_scope'
  | 'provider_not_configured'
  | 'rate_limited'
  | 'upstream_unreachable'
  | 'unknown'

export type ChatFailureRecovery = {
  copied_from: 'chat'
  created_at: string
  endpoint: '/v1/chat/completions'
  error_code: string
  error_message: string
  first_response_status: 'blocked'
  http_status: number
  model: string
  model_instance_id?: string
  next_fix: string
  next_actions: Array<{
    href: string
    label: string
  }>
  object: 'chat_failure_recovery'
  provider_blocker_code: string | null
  provider_failure_kind: ProviderFailureKind | null
  provider_request_id: string | null
  provider_runtime_repair: {
    blocker_code: string | null
    configured: boolean | null
    href: string
    label: string
    message: string
    object: 'chat_provider_runtime_repair'
    provider: string | null
    status: string | null
    status_code: number | null
  }
  provider_recovery_actions: Array<{
    href: string
    label: string
  }>
  response_id: string | null
  provider_runtime_status: string | null
  recovery_kind: ChatFailureKind
  retry_after: string | null
  retry_available: boolean
  retryable: boolean
  retry_prompt_source: 'last_user_message'
  room_id: string
  stream_diagnostics?: ChatStreamDiagnostics
}

export type ChatRetryRequestContext = {
  attempt: number
  content: string
  error_code: string
  model: string
  object: 'chat_retry_request_context'
  room_id: string
  source: 'failure_recovery'
}

export type ChatRequestLifecycle = {
  cancellable: boolean
  elapsed_ms: number
  endpoint: '/v1/chat/completions'
  model: string
  object: 'chat_request_lifecycle'
  phase:
    | 'preparing'
    | 'calling_gateway'
    | 'waiting_provider'
    | 'streaming'
    | 'finalizing'
    | 'completed'
    | 'blocked'
    | 'cancelled'
  request_id: string
  room_id: string
  started_at: string
  status: 'blocked' | 'cancelled' | 'completed' | 'running'
}

export type ChatProviderPreflight = {
  generated_at: string
  model: string
  next_best_action: {
    href: string
    label: string
    reason: string
  }
  object: 'provider_runtime_preflight'
  provider: string
  providers: Array<{
    base_url_origin: string | null
    blocker_code: string | null
    configured: boolean
    latency_ms: number | null
    message: string
    model: string | null
    provider: string
    recovery_actions?: Array<{
      href: string
      label: string
    }>
    reachable: boolean
    status: string
    status_code: number | null
  }>
  summary: {
    blocked_count: number
    provider_not_configured_count: number
    ready_count: number
    upstream_unreachable_count: number
  }
}

export type ChatFirstSuccessEvidence = {
  activity_href: string
  billing_href: string
  copied_from: 'chat'
  created_at: string
  dashboard_hrefs: {
    api_keys: string
    billing: string
    usage: string
  }
  endpoint: '/v1/chat/completions'
  first_response_status: 'success'
  has_usage: boolean
  model: string
  object: string
  playground_href: string
  provider_blocker_code: string | null
  provider_runtime_status: string | null
  response_id: string
  response_object: string
  room_id: string
  usage: unknown
}

export type ChatUsageLedgerResult = {
  activity_href: string
  billing_href: string
  copied_from: 'chat'
  created_at: string
  endpoint: '/v1/chat/completions'
  has_usage: boolean
  ledger_status: 'linked' | 'pending'
  model: string
  object: 'chat_usage_ledger_result'
  response_id: string
  room_id: string
  support_action_log_href: string | null
  support_action_log_id: string | null
  support_export_href: string | null
  usage_summary: {
    completion_tokens: number | null
    prompt_tokens: number | null
    total_tokens: number | null
  }
}

export type ChatSupportEvidenceReceipt = {
  action_log_href: string
  action_log_id: string
  created_at: string
  evidence_kind: 'failure' | 'first_success'
  model: string
  next_operator_step: string
  object: 'chat_support_evidence_receipt'
  support_export_href: string
}

export type UseChatCompletionOptions = {
  activeRoom: ChatRoom | null | undefined
  rooms: ChatRoom[]
  primaryModel: ChatGatewayModel | undefined
  primaryProviderPreflight: ChatProviderPreflight['providers'][number] | null
  /** All models currently selected in the active room (used for fan-out). */
  selectedModels?: ChatGatewayModel[]
  availableModels?: ChatGatewayModel[]
  modelSelectionReady?: boolean
  workspaceId?: string
  userId?: string
  params?: AdvancedParams
  reasoningEnabledByModel?: Readonly<Record<string, boolean>>
  sessionZdrEnabled?: boolean
  serverTools?: Array<{ type: 'openrouter:datetime' }>
  prompt: string
  setPrompt: (value: string) => void
  t: (key: string) => string
  appendMessages: (roomId: string, messages: ChatMessage[]) => void
  replaceMessage: (
    roomId: string,
    messageId: string,
    update: Pick<ChatMessage, 'content' | 'modelId' | 'status'> &
      Partial<Pick<ChatMessage, 'toolCalls' | 'totalTokens' | 'generationId'>>,
  ) => void
  setActiveRoomId: (id: string) => void
  setStatus: (value: string | null) => void
  attachments?: ChatAttachment[]
  clearAttachments?: () => void
}

export function useChatCompletion(options: UseChatCompletionOptions) {
  const {
    activeRoom,
    rooms,
    primaryModel,
    primaryProviderPreflight,
    selectedModels,
    availableModels,
    modelSelectionReady = true,
    workspaceId,
    userId,
    params,
    reasoningEnabledByModel,
    sessionZdrEnabled = false,
    serverTools = [],
    prompt,
    setPrompt,
    t,
    appendMessages,
    replaceMessage,
    setActiveRoomId,
    setStatus,
    attachments = [],
    clearAttachments,
  } = options

  const effectiveParams: AdvancedParams = params ?? {
    temperature: 1, topP: 1, maxTokens: 768,
    frequencyPenalty: 0, presencePenalty: 0,
    seed: null, stop: '', systemPrompt: '',
  }
  const effectiveParamsRef = useRef(effectiveParams)
  effectiveParamsRef.current = effectiveParams
  const reasoningEnabledRef = useRef(reasoningEnabledByModel)
  reasoningEnabledRef.current = reasoningEnabledByModel
  const sessionZdrEnabledRef = useRef(sessionZdrEnabled)
  sessionZdrEnabledRef.current = sessionZdrEnabled

  const [isSending, setIsSending] = useState(false)
  const evidenceStorageKey = userId
    ? chatCompletionStorageKeyForScope('evidence', userId, workspaceId)
    : null
  const failureStorageKey = userId
    ? chatCompletionStorageKeyForScope('failure', userId, workspaceId)
    : null
  const [lastEvidence, setLastEvidence] = useState<ChatFirstSuccessEvidence | null>(null)
  const [lastFailure, setLastFailure] = useState<ChatFailureRecovery | null>(null)
  const [lastRetryRequest, setLastRetryRequest] = useState<ChatRetryRequestContext | null>(null)
  const [requestLifecycle, setRequestLifecycle] = useState<ChatRequestLifecycle | null>(null)
  const [lastSupportReceipt, setLastSupportReceipt] = useState<ChatSupportEvidenceReceipt | null>(null)
  const [supportReceiptStatus, setSupportReceiptStatus] = useState<string | null>(null)
  const requestAbortControllerRef = useRef<AbortController | null>(null)
  const supportEvidenceEpochRef = useRef(0)
  const requestScopeEpochRef = useRef(0)
  const lastRequestAttachmentsRef = useRef<ChatAttachment[]>([])

  useEffect(() => {
    requestScopeEpochRef.current += 1
    requestAbortControllerRef.current?.abort()
    requestAbortControllerRef.current = null
    supportEvidenceEpochRef.current += 1
    setIsSending(false)
    setRequestLifecycle(null)
    setLastSupportReceipt(null)
    setSupportReceiptStatus(null)
    setLastEvidence(
      evidenceStorageKey ? readStoredFirstSuccessEvidence(evidenceStorageKey) : null,
    )
    setLastFailure(
      failureStorageKey ? readStoredFailureRecovery(failureStorageKey) : null,
    )
  }, [evidenceStorageKey, failureStorageKey])

  useEffect(() => {
    if (requestLifecycle?.status !== 'running') {
      return
    }

    const timer = window.setInterval(() => {
      setRequestLifecycle((current) =>
        current?.status === 'running'
          ? {
              ...current,
              elapsed_ms: Date.now() - Date.parse(current.started_at),
            }
          : current,
      )
    }, 500)

    return () => window.clearInterval(timer)
  }, [requestLifecycle?.request_id, requestLifecycle?.status])

  const usageLedgerResult = lastEvidence
    ? createChatUsageLedgerResult({
        evidence: lastEvidence,
        receipt: lastSupportReceipt,
      })
    : null

  const updateRequestLifecyclePhase = useCallback((phase: ChatRequestLifecycle['phase']) => {
    setRequestLifecycle((current) =>
      current?.status === 'running'
        ? {
            ...current,
            elapsed_ms: Date.now() - Date.parse(current.started_at),
            phase,
          }
        : current,
    )
  }, [])

  const completeRequestLifecycle = useCallback(
    (status: Extract<ChatRequestLifecycle['status'], 'blocked' | 'cancelled' | 'completed'>) => {
      setRequestLifecycle((current) =>
        current
          ? {
              ...current,
              cancellable: false,
              elapsed_ms: Date.now() - Date.parse(current.started_at),
              phase: status,
              status,
            }
          : current,
      )
    },
    [],
  )

  const submitChatSupportEvidence = useCallback(
    async (input: {
      payload: ChatFailureRecovery | ChatFirstSuccessEvidence | Record<string, unknown>
    }) => {
      const evidenceEpoch = supportEvidenceEpochRef.current
      setSupportReceiptStatus(t('chat.supportEvidenceSaving'))

      try {
        // Stream diagnostics stay local unless the user explicitly copies them.
        const payload: Record<string, unknown> = { ...input.payload }
        delete payload.stream_diagnostics
        const response = await fetch('/api/chat/support-evidence', {
          body: JSON.stringify(payload),
          headers: {
            'content-type': 'application/json',
          },
          method: 'POST',
        })
        const json = (await response.json()) as unknown

        if (evidenceEpoch !== supportEvidenceEpochRef.current) {
          return
        }

        if (!response.ok || !isChatSupportEvidenceReceipt(json)) {
          setSupportReceiptStatus(t('chat.supportEvidenceFailed'))
          return
        }

        setLastSupportReceipt(json)
        setSupportReceiptStatus(t('chat.supportEvidenceSaved'))
      } catch {
        if (evidenceEpoch === supportEvidenceEpochRef.current) {
          setSupportReceiptStatus(t('chat.supportEvidenceFailed'))
        }
      }
    },
    [t],
  )

  /**
   * Core per-model send: sends `content` to `targetModel` within `targetRoom`.
   * Tags the resulting assistant message with `targetModel.id`.
   * Reuses the full streaming + retry lifecycle path.
   * Called by `sendPrompt` for each selected model (fan-out) or just the primary model.
   *
   * `onUpdatePhase` / `onComplete`: lifecycle state updaters — callers supply
   *   model-specific versions so fan-out models each have an isolated lifecycle.
   * `suppressRetryState`: when true, skip writing global lastFailure /
   *   lastRetryRequest (used in fan-out to avoid concurrent-failure races).
   */
  const sendToModel = useCallback(
    async (input: {
      content: string
      targetModel: ChatGatewayModel
      targetRoom: ChatRoom
      pendingMessageId: string
      lifecycle: ChatRequestLifecycle
      requestController: AbortController
      retryOf?: ChatFailureRecovery
      onUpdatePhase?: (phase: ChatRequestLifecycle['phase']) => void
      onComplete?: (status: Extract<ChatRequestLifecycle['status'], 'blocked' | 'cancelled' | 'completed'>) => void
      suppressRetryState?: boolean
      scopeEpoch: number
      attachments?: ChatAttachment[]
      reuseLastUserMessage?: boolean
    }) => {
      const {
        content,
        targetModel,
        targetRoom,
        pendingMessageId,
        lifecycle,
        requestController,
        retryOf,
        onUpdatePhase,
        onComplete,
        suppressRetryState,
        attachments: requestAttachments = [],
        reuseLastUserMessage,
      } = input

      const isCurrentScope = () =>
        requestScopeEpochRef.current === input.scopeEpoch &&
        !requestController.signal.aborted

      const effectiveUpdatePhase = onUpdatePhase ?? updateRequestLifecyclePhase
      const effectiveComplete = onComplete ?? completeRequestLifecycle

      try {
        const currentParams = effectiveParamsRef.current
        const reasoningEnabled = reasoningEnabledRef.current?.[targetModel.instanceId ?? targetModel.id]
        effectiveUpdatePhase('calling_gateway')
        const response = await fetch(
          workspaceId
            ? `/api/chat/completions?workspace_id=${encodeURIComponent(workspaceId)}`
            : '/api/chat/completions',
          {
            body: JSON.stringify({
              max_tokens: currentParams.maxTokens,
              temperature: currentParams.temperature,
              top_p: currentParams.topP,
              ...(typeof reasoningEnabled === 'boolean' && targetModel.supportedParameters.includes('reasoning')
                ? { reasoning: { enabled: reasoningEnabled } }
                : {}),
              ...(serverTools.length > 0 ? { tools: serverTools } : {}),
              ...buildOptionalSamplingParams(currentParams),
              messages: buildChatRequestMessages({
                content,
                attachments: requestAttachments,
                systemPrompt: currentParams.systemPrompt,
                reuseLastUserMessage,
                history: targetRoom.messages.filter(message =>
                  !targetRoom.modelInstances || message.role !== 'assistant' ||
                  modelInstanceKey(message) === (targetModel.instanceId ?? targetModel.id),
                ),
              }),
              model: targetModel.id,
              ...(sessionZdrEnabledRef.current
                ? { provider: { data_collection: 'deny', zdr: true } }
                : {}),
              ...(targetModel.id === AUTO_ROUTER_MODEL.id
                ? { plugins: [{ id: 'auto-router', costQualityTradeoff: 7 }] }
                : {}),
              stream: true,
              stream_options: {
                include_usage: true,
              },
            }),
            headers: {
              'content-type': 'application/json',
              'http-referer': window.location.origin,
              'x-openrouter-title': 'WheelRouter Chat',
            },
            method: 'POST',
            signal: requestController.signal,
          },
        )
        if (!isCurrentScope()) return
        effectiveUpdatePhase('waiting_provider')

        const contentType = response.headers.get('content-type') ?? ''

        if (!response.ok) {
          const json = contentType.includes('application/json')
            ? ((await response.json()) as ChatCompletionResponse)
            : null
          if (!isCurrentScope()) return
          effectiveComplete('blocked')
          const recovery = createChatFailureRecovery({
            errorCode: json?.error?.code,
            errorMessage: json?.error?.message || `${t('chat.requestFailed')} (${response.status})`,
            errorType: json?.error?.metadata?.error_type ?? json?.error?.type,
            httpStatus: response.status,
            modelId: targetModel.id,
            modelInstanceId: targetModel.instanceId,
            providerPreflight: primaryProviderPreflight,
            providerRequestId: response.headers.get('x-request-id'),
            responseId: response.headers.get('x-generation-id'),
            retryAfter: response.headers.get('retry-after'),
            roomId: targetRoom.id,
            t,
          })
          if (failureStorageKey) persistFailureRecovery(recovery, failureStorageKey)
          if (!suppressRetryState) {
            setLastFailure(recovery)
            setLastRetryRequest(createRetryContext(recovery, content, lastRetryRequest))
          }
          void submitChatSupportEvidence({
            payload: {
              ...recovery,
              retry_available: recovery.retry_available,
              retry_prompt_source: 'last_user_message',
              request_elapsed_ms: requestLifecycleElapsed(lifecycle),
              request_lifecycle_status: 'blocked',
              request_phase: 'blocked',
              response_streamed: contentType.includes('text/event-stream'),
              stream_chunk_count: 0,
              stream_completed: false,
              support_kind: 'failure',
            },
          })
          replaceMessage(targetRoom.id, pendingMessageId, {
            content: formatChatFailureMessage(recovery, t),
            modelId: targetModel.id,
            status: 'error',
          })
          setStatus(t('chat.requestFailed'))
          return
        }

        if (contentType.includes('text/event-stream')) {
          effectiveUpdatePhase('streaming')
          let streamedAnswer = ''
          const streamResult = await readChatCompletionStream(response, {
            onContent: (streamedContent) => {
              if (!isCurrentScope()) return
              streamedAnswer = streamedContent
              replaceMessage(targetRoom.id, pendingMessageId, {
                content: streamedContent || t('chat.assistantStreaming'),
                modelId: targetModel.id,
                status: 'pending',
              })
            },
            onToolCalls: (toolCalls) => {
              if (!isCurrentScope()) return
              replaceMessage(targetRoom.id, pendingMessageId, {
                content: streamedAnswer,
                modelId: targetModel.id,
                status: 'pending',
                toolCalls,
              })
            },
          })
          if (!isCurrentScope()) return
          const streamValidation = validateChatCompletionStream(streamResult)
          if (!streamValidation.ok) {
            throw new ChatStreamResponseError(streamValidation, streamResult)
          }
          effectiveUpdatePhase('finalizing')
          const answer = streamResult.content.trim()
          const evidence = createFirstSuccessEvidence({
            json: {
              choices: [
                {
                  message: {
                    content: answer,
                    role: 'assistant',
                    tool_calls: streamResult.tool_calls,
                  },
                },
              ],
              id: streamValidation.generation_id ?? undefined,
              object: 'chat.completion',
              usage: streamResult.usage,
            },
            modelId: targetModel.id,
            providerPreflight: primaryProviderPreflight,
            roomId: targetRoom.id,
          })
          if (evidence) {
            if (evidenceStorageKey) {
              window.localStorage.setItem(evidenceStorageKey, JSON.stringify(evidence))
            }
            setLastEvidence(evidence)
          }
          if (!suppressRetryState) {
            setLastFailure(null)
            setLastRetryRequest(null)
            if (failureStorageKey) window.localStorage.removeItem(failureStorageKey)
          }
          if (evidence) {
            void submitChatSupportEvidence({
              payload: {
                ...evidence,
                request_elapsed_ms: requestLifecycleElapsed(lifecycle),
                request_lifecycle_status: 'completed',
                request_phase: 'completed',
                response_streamed: true,
                retry_attempt: retryOf ? (lastRetryRequest?.attempt ?? 0) + 1 : 0,
                retry_resolved_failure_code: retryOf?.error_code ?? null,
                stream_chunk_count: streamResult.chunk_count,
                stream_completed: streamResult.completed,
                support_kind: 'first_success',
              },
            })
          }
          replaceMessage(targetRoom.id, pendingMessageId, {
            content:
              answer ||
              (streamResult.tool_calls.length > 0
                ? ''
                : t('chat.emptyResponse')),
            modelId: targetModel.id,
            status: 'sent',
            toolCalls: streamResult.tool_calls,
            ...readChatMessageMetadata({ totalTokens: summarizeChatUsage(streamResult.usage).total_tokens, generationId: evidence?.response_id }),
          })
          effectiveComplete('completed')
          setStatus(t('chat.sent'))
          return
        }

        const json = (await response.json()) as ChatCompletionResponse
        if (!isCurrentScope()) return
        effectiveUpdatePhase('finalizing')
        const answer = json.choices?.[0]?.message?.content?.trim()
        const toolCalls = normalizeChatToolCalls(
          json.choices?.[0]?.message?.tool_calls,
        )
        const evidence = createFirstSuccessEvidence({
          json: {
            ...json,
            id: response.headers.get('x-generation-id') ?? json.id,
          },
          modelId: targetModel.id,
          providerPreflight: primaryProviderPreflight,
          roomId: targetRoom.id,
        })
        if (evidence) {
          if (evidenceStorageKey) {
            window.localStorage.setItem(evidenceStorageKey, JSON.stringify(evidence))
          }
          setLastEvidence(evidence)
        }
        if (!suppressRetryState) {
          setLastFailure(null)
          setLastRetryRequest(null)
          if (failureStorageKey) window.localStorage.removeItem(failureStorageKey)
        }
        if (evidence) {
          void submitChatSupportEvidence({
            payload: {
              ...evidence,
              request_elapsed_ms: requestLifecycleElapsed(lifecycle),
              request_lifecycle_status: 'completed',
              request_phase: 'completed',
              response_streamed: false,
              retry_attempt: retryOf ? (lastRetryRequest?.attempt ?? 0) + 1 : 0,
              retry_resolved_failure_code: retryOf?.error_code ?? null,
              stream_chunk_count: 0,
              stream_completed: false,
              support_kind: 'first_success',
            },
          })
        }
        replaceMessage(targetRoom.id, pendingMessageId, {
          content:
            answer || (toolCalls.length > 0 ? '' : t('chat.emptyResponse')),
          modelId: targetModel.id,
          status: 'sent',
          toolCalls,
          ...readChatMessageMetadata({ totalTokens: summarizeChatUsage(json.usage).total_tokens, generationId: evidence?.response_id }),
        })
        effectiveComplete('completed')
        setStatus(t('chat.sent'))
      } catch (error) {
        if (!isCurrentScope()) return
        // Not authenticated — redirect to sign-in so the user can log in and
        // come back, rather than showing a confusing "network_error" message.
        if (error instanceof Error && error.message === 'session_key_unavailable') {
          window.location.href = '/login?redirect=' + encodeURIComponent(window.location.pathname)
          return
        }
        const streamError =
          error instanceof ChatStreamResponseError ? error : null
        const cancelled =
          (error instanceof DOMException && error.name === 'AbortError') ||
          streamError?.result.stream_diagnostics?.transport_error === 'aborted'
        const lifecycleStatus = cancelled ? 'cancelled' : 'blocked'
        effectiveComplete(lifecycleStatus)
        const recovery = createChatFailureRecovery({
          errorCode: cancelled
            ? 'request_cancelled'
            : streamError?.validation.code ?? 'network_error',
          errorMessage:
            cancelled
              ? t('chat.requestCancelled')
              : error instanceof Error
                ? error.message
                : t('chat.requestFailed'),
          httpStatus: cancelled
            ? 499
            : streamError?.result.stream_diagnostics?.transport_error === 'read_failed'
              ? 0
              : (streamError?.result.stream_error?.status_code ??
              (streamError ? 502 : 0)),
          modelId: targetModel.id,
          modelInstanceId: targetModel.instanceId,
          providerPreflight: primaryProviderPreflight,
          responseId: streamError?.result.response_id,
          streamDiagnostics: streamError?.result.stream_diagnostics,
          roomId: targetRoom.id,
          t,
        })
        if (failureStorageKey) persistFailureRecovery(recovery, failureStorageKey)
        if (!suppressRetryState) {
          setLastFailure(recovery)
          setLastRetryRequest(createRetryContext(recovery, content, lastRetryRequest))
        }
        void submitChatSupportEvidence({
          payload: {
            ...recovery,
            request_cancelled: cancelled,
            request_elapsed_ms: requestLifecycleElapsed(lifecycle),
            request_lifecycle_status: lifecycleStatus,
            request_phase: lifecycleStatus,
            response_streamed: true,
            retry_available: recovery.retry_available,
            retry_prompt_source: 'last_user_message',
            stream_chunk_count: streamError?.result.chunk_count ?? 0,
            stream_completed: streamError?.result.completed ?? false,
            support_kind: 'failure',
          },
        })
        replaceMessage(targetRoom.id, pendingMessageId, {
          content: formatChatFailureMessage(recovery, t),
          modelId: targetModel.id,
          status: 'error',
        })
        setStatus(cancelled ? t('chat.requestCancelled') : t('chat.requestFailed'))
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      completeRequestLifecycle,
      lastRetryRequest,
      primaryProviderPreflight,
      serverTools,
      replaceMessage,
      setStatus,
      submitChatSupportEvidence,
      t,
      updateRequestLifecyclePhase,
      workspaceId,
      evidenceStorageKey,
      failureStorageKey,
    ],
  )

  const sendPrompt = useCallback(
    async (
      promptOverride?: string,
      options?: {
        modelId?: string
        retryOf?: ChatFailureRecovery
        roomId?: string
        modelInstanceId?: string
        reuseLastUserMessage?: boolean
        attachments?: ChatAttachment[]
      },
    ) => {
      if (!modelSelectionReady) {
        setStatus(t('modelSelection.unavailable'))
        return
      }
      const content = (promptOverride ?? prompt).trim()
      const scopeEpoch = requestScopeEpochRef.current
      const targetRoom =
        rooms.find((room) => room.id === options?.roomId) ?? activeRoom
      const targetModel = options?.modelInstanceId
        ? selectedModels?.find((model) => (model.instanceId ?? model.id) === options.modelInstanceId && model.id === options.modelId)
        : options?.modelId
        ? selectedModels?.find((model) => model.id === options.modelId) ?? availableModels?.find((model) => model.id === options.modelId)
        : primaryModel

      if (!targetRoom || !targetModel) {
        setStatus(t('modelSelection.unavailable'))
        return
      }

      if (!content) {
        setStatus(t('chat.emptyPrompt'))
        return
      }

      const requestAttachments = options?.attachments
        ?? (options?.retryOf ? lastRequestAttachmentsRef.current : attachments)
      const dispatchModels = !options?.modelId && selectedModels && selectedModels.length > 1
        ? selectedModels
        : [targetModel]
      try {
        dispatchModels.forEach((model) => validateChatAttachmentsForModel(requestAttachments, model))
      } catch (error) {
        const code = error instanceof ChatAttachmentError
          ? error.code
          : 'attachment_model_unsupported'
        setStatus(t(`chat.${code}`))
        return
      }
      lastRequestAttachmentsRef.current = [...requestAttachments]

      setLastEvidence(null)
      setLastFailure(null)
      setLastSupportReceipt(null)
      setSupportReceiptStatus(null)
      supportEvidenceEpochRef.current += 1
      if (evidenceStorageKey) window.localStorage.removeItem(evidenceStorageKey)
      if (failureStorageKey) window.localStorage.removeItem(failureStorageKey)
      setIsSending(true)
      setStatus(t('chat.sending'))
      setPrompt('')
      clearAttachments?.()

      // Determine models to fan out to. Fan-out only when >1 model is selected and
      // no explicit modelId override is provided (retry always targets a single model).
      const fanOutModels =
        !options?.modelId && selectedModels && selectedModels.length > 1
          ? selectedModels
          : null

      if (fanOutModels) {
        // Multi-model: send user message once, then a pending assistant message per model.
        const userMessage = createMessage({ content, role: 'user' })
        const pendingMessages = fanOutModels.map((model) =>
          createMessage({
            content: t('chat.assistantThinking'),
            modelId: model.id,
            modelInstanceId: model.instanceId,
            role: 'assistant',
            status: 'pending',
          }),
        )
        appendMessages(targetRoom.id, [
          ...(options?.reuseLastUserMessage ? [] : [userMessage]),
          ...pendingMessages,
        ])

        const requestController = new AbortController()
        requestAbortControllerRef.current = requestController

        // Bug I1 fix: each fan-out model gets its OWN lifecycle object so that
        // one model settling does not overwrite a sibling's live streaming state.
        // The shared `requestLifecycle` state is seeded with a combined lifecycle
        // for the overall request indicator; per-model updates are isolated via
        // the onUpdatePhase / onComplete callbacks passed to sendToModel.
        const perModelLifecycles = fanOutModels.map((model) =>
          createRequestLifecycle({ modelId: model.id, roomId: targetRoom.id }),
        )
        // Use the first model's lifecycle for the shared hook state (drives the
        // top-level elapsed timer / cancellable indicator).
        setRequestLifecycle(perModelLifecycles[0]!)

        try {
          await Promise.all(
            fanOutModels.map((model, index) => {
              const modelLifecycle = perModelLifecycles[index]!
              return sendToModel({
                content,
                targetModel: model,
                targetRoom,
                pendingMessageId: pendingMessages[index]!.id,
                lifecycle: modelLifecycle,
                requestController,
                scopeEpoch,
                attachments: requestAttachments,
                reuseLastUserMessage: options?.reuseLastUserMessage,
                retryOf: options?.retryOf,
                // Bug I1 fix: isolated phase/complete callbacks operate on
                // this model's own lifecycle snapshot — no shared mutation.
                onUpdatePhase: (phase) => {
                  setRequestLifecycle((current) =>
                    current?.request_id === modelLifecycle.request_id && current.status === 'running'
                      ? { ...current, elapsed_ms: Date.now() - Date.parse(current.started_at), phase }
                      : current,
                  )
                },
                onComplete: (status) => {
                  setRequestLifecycle((current) =>
                    current?.request_id === modelLifecycle.request_id
                      ? { ...current, cancellable: false, elapsed_ms: Date.now() - Date.parse(current.started_at), phase: status, status }
                      : current,
                  )
                },
                // Bug I2 fix: suppress global retry-state writes in fan-out to
                // avoid concurrent failures racing on stale lastRetryRequest.
                suppressRetryState: true,
              })
            }),
          )
        } finally {
          if (
            requestScopeEpochRef.current === scopeEpoch &&
            requestAbortControllerRef.current === requestController
          ) {
            setIsSending(false)
            requestAbortControllerRef.current = null
          }
        }
        return
      }

      // Single-model path: identical to original behavior.
      const pendingMessage = createMessage({
        content: t('chat.assistantThinking'),
        modelId: targetModel.id,
        modelInstanceId: targetModel.instanceId,
        role: 'assistant',
        status: 'pending',
      })
      appendMessages(
        targetRoom.id,
        [
          ...(options?.reuseLastUserMessage ? [] : [createMessage({ content, role: 'user' })]),
          pendingMessage,
        ],
      )
      const requestController = new AbortController()
      requestAbortControllerRef.current = requestController
      const lifecycle = createRequestLifecycle({
        modelId: targetModel.id,
        roomId: targetRoom.id,
      })
      setRequestLifecycle(lifecycle)
      if (options?.retryOf) {
        setLastRetryRequest(createRetryContext(options.retryOf, content, lastRetryRequest))
        setStatus(t('chat.retryingFirstRequest'))
      }

      try {
        await sendToModel({
          content,
          targetModel,
          targetRoom,
          pendingMessageId: pendingMessage.id,
          lifecycle,
          requestController,
          scopeEpoch,
          retryOf: options?.retryOf,
          attachments: requestAttachments,
                reuseLastUserMessage: options?.reuseLastUserMessage,
        })
      } finally {
        if (
          requestScopeEpochRef.current === scopeEpoch &&
          requestAbortControllerRef.current === requestController
        ) {
          setIsSending(false)
          requestAbortControllerRef.current = null
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      activeRoom,
      availableModels,
      modelSelectionReady,
      appendMessages,
      lastRetryRequest,
      primaryModel,
      prompt,
      rooms,
      selectedModels,
      sendToModel,
      setPrompt,
      setStatus,
      t,
      attachments,
      clearAttachments,
    ],
  )

  const stopCurrentRequest = useCallback(() => {
    requestAbortControllerRef.current?.abort()
    setStatus(t('chat.requestCancelling'))
    setRequestLifecycle((current) =>
      current?.status === 'running'
        ? {
            ...current,
            cancellable: false,
            phase: 'cancelled',
            status: 'cancelled',
          }
        : current,
    )
  }, [setStatus, t])

  const retryLastFailedRequest = useCallback(() => {
    if (!lastFailure) {
      return
    }

    const retryRoom = rooms.find((room) => room.id === lastFailure.room_id)
    const retryPrompt = findLastUserPrompt(retryRoom)

    if (!retryPrompt) {
      setStatus(t('chat.retryNoPrompt'))
      return
    }

    setActiveRoomId(lastFailure.room_id)
    void sendPrompt(retryPrompt, {
      modelId: lastFailure.model,
      modelInstanceId: lastFailure.model_instance_id,
      retryOf: lastFailure,
      roomId: lastFailure.room_id,
      reuseLastUserMessage: true,
    })
  }, [lastFailure, rooms, sendPrompt, setActiveRoomId, setStatus, t])

  return {
    isSending,
    lastEvidence,
    setLastEvidence,
    lastFailure,
    setLastFailure,
    lastRetryRequest,
    requestLifecycle,
    lastSupportReceipt,
    supportReceiptStatus,
    usageLedgerResult,
    sendPrompt,
    stopCurrentRequest,
    retryLastFailedRequest,
    submitChatSupportEvidence,
  }
}

function createMessage(input: {
  content: string
  modelId?: string
  modelInstanceId?: string
  role: 'assistant' | 'system' | 'user'
  status?: ChatMessage['status']
}): ChatMessage {
  return {
    content: input.content,
    createdAt: new Date().toISOString(),
    id: createId(),
    modelId: input.modelId,
    modelInstanceId: input.modelInstanceId,
    role: input.role,
    status: input.status ?? 'sent',
  }
}

function createRequestLifecycle(input: {
  modelId: string
  roomId: string
}): ChatRequestLifecycle {
  return {
    cancellable: true,
    elapsed_ms: 0,
    endpoint: '/v1/chat/completions',
    model: input.modelId,
    object: 'chat_request_lifecycle',
    phase: 'preparing',
    request_id: createId(),
    room_id: input.roomId,
    started_at: new Date().toISOString(),
    status: 'running',
  }
}

function requestLifecycleElapsed(lifecycle: ChatRequestLifecycle) {
  return Math.max(0, Date.now() - Date.parse(lifecycle.started_at))
}

export async function readChatCompletionStream(
  response: Response,
  options: {
    onContent: (content: string) => void
    onToolCalls?: (toolCalls: Array<ChatToolCall>) => void
  },
): Promise<ChatStreamReadResult> {
  const diagnostics: ChatStreamDiagnostics = {
    received_bytes: 0,
    data_event_count: 0,
    parsed_json_count: 0,
    done_received: false,
    content_type: readAllowedStreamHeader(
      response.headers.get('content-type')?.split(';')[0] ?? null,
      ['text/event-stream', 'application/json', 'text/plain', 'text/html'],
    ),
    content_encoding: readAllowedStreamHeader(
      response.headers.get('content-encoding'),
      ['identity', 'gzip', 'br', 'deflate', 'zstd'],
    ),
    transport_error: null,
  }
  const reader = response.body?.getReader()

  if (!reader) {
    return {
      chunk_count: 0,
      completed: false,
      content: '',
      response_id: response.headers.get('x-generation-id'),
      stream_error: null,
      stream_diagnostics: diagnostics,
      tool_calls: [],
      usage: undefined,
    }
  }

  const decoder = new TextDecoder()
  let buffer = ''
  let previousChunkEndedWithCr = false
  let chunkCount = 0
  let completed = false
  let content = ''
  const responseId = readChatFirstSuccessGenerationId(
    response.headers.get('x-generation-id'),
  )
  let streamError: ChatStreamError | null = null
  const toolCalls = new Map<number, ChatToolCall>()
  let usage: unknown

  function snapshotToolCalls() {
    return [...toolCalls.values()]
      .sort((left, right) => left.index - right.index)
      .map((toolCall) => ({
        ...toolCall,
        function: { ...toolCall.function },
      }))
  }

  function appendStreamText(text: string) {
    if (!text) return
    // CR is a complete SSE line ending; a following LF belongs to that same
    // ending even when the transport splits CRLF across network chunks.
    if (previousChunkEndedWithCr && text.startsWith('\n')) {
      text = text.slice(1)
    }
    previousChunkEndedWithCr = text.endsWith('\r')
    buffer += text.replace(/\r\n|\r/g, '\n')
  }

  function consumeEventBlock(block: string) {
    const dataLines = block
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice('data:'.length).trim())

    if (dataLines.some(Boolean)) diagnostics.data_event_count += 1

    for (const dataLine of dataLines) {
      if (!dataLine) {
        continue
      }

      if (dataLine === '[DONE]') {
        completed = true
        diagnostics.done_received = true
        continue
      }

      try {
        const chunk = JSON.parse(dataLine) as ChatCompletionStreamChunk
        chunkCount += 1
        diagnostics.parsed_json_count += 1
        if (chunk.error) {
          streamError = {
            code:
              chunk.error.metadata?.error_type ??
              (chunk.error.code !== undefined
                ? String(chunk.error.code)
                : 'stream_error'),
            message: chunk.error.message ?? 'The provider stream failed.',
            status_code:
              typeof chunk.error.code === 'number' ? chunk.error.code : null,
          }
        }
        usage = chunk.usage ?? usage
        const primaryChoices = chunk.choices?.filter(
          (choice, choicePosition) => (choice.index ?? choicePosition) === 0,
        )
        const nextDelta = primaryChoices
          ?.map((choice) => choice.delta?.content)
          .filter((item): item is string => Boolean(item))
          .join('')

        if (nextDelta) {
          content += nextDelta
          options.onContent(content)
        }

        let toolCallsChanged = false
        for (const choice of primaryChoices ?? []) {
          for (const [toolPosition, delta] of (
            choice.delta?.tool_calls ?? []
          ).entries()) {
            const index = delta.index ?? toolPosition
            const current = toolCalls.get(index) ?? {
              function: {
                arguments: '',
                name: '',
              },
              id: '',
              index,
              type: 'function' as const,
            }

            toolCalls.set(index, {
              function: {
                arguments:
                  current.function.arguments +
                  (delta.function?.arguments ?? ''),
                name: delta.function?.name ?? current.function.name,
              },
              id: delta.id ?? current.id,
              index,
              type: 'function',
            })
            toolCallsChanged = true
          }
        }

        if (toolCallsChanged) {
          options.onToolCalls?.(snapshotToolCalls())
        }
      } catch {
        // Ignore malformed diagnostic SSE frames; provider/runtime failures are
        // still handled by the surrounding request lifecycle and recovery path.
      }
    }
  }

  while (true) {
    let next: ReadableStreamReadResult<Uint8Array>
    try {
      next = await reader.read()
    } catch (error) {
      diagnostics.transport_error =
        error instanceof DOMException && error.name === 'AbortError'
          ? 'aborted'
          : 'read_failed'
      break
    }
    const { done, value } = next

    if (value) {
      diagnostics.received_bytes += value.byteLength
      appendStreamText(decoder.decode(value, { stream: !done }))
      const blocks = buffer.split('\n\n')
      buffer = blocks.pop() ?? ''

      for (const block of blocks) {
        consumeEventBlock(block)
      }
    }

    if (done) {
      appendStreamText(decoder.decode())
      if (buffer.trim()) {
        consumeEventBlock(buffer)
      }
      break
    }
  }

  return {
    chunk_count: chunkCount,
    completed,
    content,
    response_id: responseId,
    stream_error: streamError,
    stream_diagnostics: diagnostics,
    tool_calls: snapshotToolCalls(),
    usage,
  }
}

function readAllowedStreamHeader<const T extends string>(
  value: string | null,
  allowed: readonly T[],
): T | 'other' | null {
  if (value === null) return null
  return allowed.find((item) => item === value.trim().toLowerCase()) ?? 'other'
}

export function validateChatCompletionStream(
  result: ChatStreamReadResult,
): ChatStreamValidationResult {
  const toolCalls = result.tool_calls ?? []

  if (result.stream_diagnostics?.transport_error) {
    const aborted = result.stream_diagnostics.transport_error === 'aborted'
    return {
      code: aborted ? 'request_cancelled' : 'network_error',
      message: aborted ? 'The request was cancelled.' : 'The response stream could not be read.',
      ok: false,
    }
  }

  if (result.stream_error) {
    return {
      code: result.stream_error.code,
      message: result.stream_error.message,
      ok: false,
    }
  }

  if (!result.completed) {
    return {
      code: 'incomplete_stream_response',
      message: 'The provider stream ended before the [DONE] event.',
      ok: false,
    }
  }

  if (!result.content.trim() && toolCalls.length === 0) {
    return {
      code: 'empty_stream_response',
      message:
        'The provider stream completed without assistant content or tool calls.',
      ok: false,
    }
  }

  if (
    toolCalls.some(
      (toolCall) =>
        !toolCall.id.trim() ||
        !toolCall.function.name.trim() ||
        !isCompleteToolArguments(toolCall.function.arguments),
    )
  ) {
    return {
      code: 'invalid_stream_tool_calls',
      message: 'The completed stream included an invalid tool call.',
      ok: false,
    }
  }

  const usage = summarizeChatUsage(result.usage)
  if (
    usage.prompt_tokens === null ||
    usage.completion_tokens === null ||
    usage.total_tokens === null ||
    usage.prompt_tokens < 0 ||
    usage.completion_tokens < 0 ||
    usage.total_tokens !== usage.prompt_tokens + usage.completion_tokens
  ) {
    return {
      code: 'invalid_stream_usage',
      message: 'The completed stream did not include valid token usage.',
      ok: false,
    }
  }

  return { generation_id: result.response_id, ok: true }
}

function isCompleteToolArguments(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown
    return Boolean(parsed) && typeof parsed === 'object' && !Array.isArray(parsed)
  } catch {
    return false
  }
}

function createId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function readStoredFirstSuccessEvidence(storageKey: string): ChatFirstSuccessEvidence | null {
  try {
    if (typeof window === 'undefined') return null
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) {
      return null
    }

    const parsed = JSON.parse(raw) as Partial<ChatFirstSuccessEvidence>
    if (
      parsed?.endpoint !== '/v1/chat/completions' ||
      typeof parsed.model !== 'string' ||
      !parsed.model ||
      typeof parsed.response_id !== 'string' ||
      !parsed.response_id
    ) {
      return null
    }

    return {
      ...parsed,
      activity_href:
        typeof parsed.activity_href === 'string'
          ? parsed.activity_href
          : `/activity?generation=${encodeURIComponent(parsed.response_id)}`,
      billing_href:
        typeof parsed.billing_href === 'string'
          ? parsed.billing_href
          : `/billing?generation=${encodeURIComponent(parsed.response_id)}#ledger`,
      copied_from: 'chat',
      created_at:
        typeof parsed.created_at === 'string'
          ? parsed.created_at
          : new Date().toISOString(),
      dashboard_hrefs: {
        api_keys: buildChatFirstSuccessDashboardHref(parsed.response_id, 'api-keys'),
        billing: buildChatFirstSuccessDashboardHref(parsed.response_id, 'billing'),
        usage: buildChatFirstSuccessDashboardHref(parsed.response_id, 'usage'),
      },
      endpoint: '/v1/chat/completions',
      first_response_status: 'success',
      has_usage: Boolean(parsed.usage),
      model: parsed.model,
      object: typeof parsed.object === 'string' ? parsed.object : 'chat.completion',
      playground_href:
        typeof parsed.playground_href === 'string'
          ? parsed.playground_href
          : `/playground?model=${encodeURIComponent(parsed.model)}`,
      provider_blocker_code:
        typeof parsed.provider_blocker_code === 'string'
          ? parsed.provider_blocker_code
          : null,
      provider_runtime_status:
        typeof parsed.provider_runtime_status === 'string'
          ? parsed.provider_runtime_status
          : null,
      response_id: parsed.response_id,
      response_object:
        typeof parsed.response_object === 'string'
          ? parsed.response_object
          : 'chat.completion',
      room_id:
        typeof parsed.room_id === 'string' && parsed.room_id
          ? parsed.room_id
          : 'unknown',
      usage: parsed.usage ?? null,
    }
  } catch {
    return null
  }
}

function readStoredFailureRecovery(storageKey: string): ChatFailureRecovery | null {
  try {
    if (typeof window === 'undefined') return null
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) {
      return null
    }

    const parsed = JSON.parse(raw) as ChatFailureRecovery
    return parsed?.endpoint === '/v1/chat/completions' &&
      parsed.object === 'chat_failure_recovery'
      ? parsed
      : null
  } catch {
    return null
  }
}

function isChatSupportEvidenceReceipt(
  value: unknown,
): value is ChatSupportEvidenceReceipt {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (value as Record<string, unknown>).object === 'chat_support_evidence_receipt' &&
    typeof (value as Record<string, unknown>).action_log_id === 'string' &&
    typeof (value as Record<string, unknown>).action_log_href === 'string' &&
    typeof (value as Record<string, unknown>).support_export_href === 'string'
  )
}

function createFirstSuccessEvidence(input: {
  json: ChatCompletionResponse
  modelId: string
  providerPreflight: ChatProviderPreflight['providers'][number] | null
  roomId: string
}): ChatFirstSuccessEvidence | null {
  const responseId = readChatFirstSuccessGenerationId(input.json.id)

  if (!responseId) {
    return null
  }

  return {
    activity_href: `/activity?generation=${encodeURIComponent(responseId)}`,
    billing_href: `/billing?generation=${encodeURIComponent(responseId)}#ledger`,
    copied_from: 'chat',
    created_at: new Date().toISOString(),
    dashboard_hrefs: {
      api_keys: buildChatFirstSuccessDashboardHref(responseId, 'api-keys'),
      billing: buildChatFirstSuccessDashboardHref(responseId, 'billing'),
      usage: buildChatFirstSuccessDashboardHref(responseId, 'usage'),
    },
    endpoint: '/v1/chat/completions',
    first_response_status: 'success',
    has_usage: Boolean(input.json.usage),
    model: input.modelId,
    object: input.json.object ?? 'chat.completion',
    playground_href: `/playground?model=${encodeURIComponent(input.modelId)}`,
    provider_blocker_code: input.providerPreflight?.blocker_code ?? null,
    provider_runtime_status: input.providerPreflight?.status ?? null,
    response_id: responseId,
    response_object: input.json.object ?? 'chat.completion',
    room_id: input.roomId,
    usage: input.json.usage ?? null,
  }
}

function readUsageNumber(usage: unknown, key: string) {
  if (usage === null || typeof usage !== 'object' || Array.isArray(usage)) {
    return null
  }

  const value = (usage as Record<string, unknown>)[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function summarizeChatUsage(
  usage: unknown,
): ChatUsageLedgerResult['usage_summary'] {
  const promptTokens =
    readUsageNumber(usage, 'prompt_tokens') ?? readUsageNumber(usage, 'input_tokens')
  const completionTokens =
    readUsageNumber(usage, 'completion_tokens') ??
    readUsageNumber(usage, 'output_tokens')
  const totalTokens =
    readUsageNumber(usage, 'total_tokens') ??
    (promptTokens !== null && completionTokens !== null
      ? promptTokens + completionTokens
      : null)

  return {
    completion_tokens: completionTokens,
    prompt_tokens: promptTokens,
    total_tokens: totalTokens,
  }
}

function createChatUsageLedgerResult(input: {
  evidence: ChatFirstSuccessEvidence
  receipt: ChatSupportEvidenceReceipt | null
}): ChatUsageLedgerResult {
  const usageSummary = summarizeChatUsage(input.evidence.usage)

  return {
    activity_href: input.evidence.activity_href,
    billing_href: input.evidence.billing_href,
    copied_from: 'chat',
    created_at: new Date().toISOString(),
    endpoint: '/v1/chat/completions',
    has_usage: input.evidence.has_usage,
    ledger_status:
      input.evidence.has_usage && usageSummary.total_tokens !== null
        ? 'linked'
        : 'pending',
    model: input.evidence.model,
    object: 'chat_usage_ledger_result',
    response_id: input.evidence.response_id,
    room_id: input.evidence.room_id,
    support_action_log_href: input.receipt?.action_log_href ?? null,
    support_action_log_id: input.receipt?.action_log_id ?? null,
    support_export_href: input.receipt?.support_export_href ?? null,
    usage_summary: usageSummary,
  }
}

export function createChatFailureRecovery(input: {
  errorCode?: string
  errorMessage: string
  errorType?: string
  httpStatus: number
  modelId: string
  modelInstanceId?: string
  providerPreflight: ChatProviderPreflight['providers'][number] | null
  providerRequestId?: string | null
  responseId?: string | null
  retryAfter?: string | null
  roomId: string
  streamDiagnostics?: ChatStreamDiagnostics
  t: (key: string) => string
}): ChatFailureRecovery {
  const errorCode = input.errorCode || 'unknown_error'
  const recoveryKind = classifyChatFailure({
    errorCode,
    errorMessage: input.errorMessage,
    httpStatus: input.httpStatus,
    providerBlockerCode: input.providerPreflight?.blocker_code ?? null,
    providerStatus: input.providerPreflight?.status ?? null,
  })
  const providerFailure = classifyProviderFailureRecovery({
    errorCode,
    errorType: input.errorType,
    httpStatus: input.httpStatus,
    providerRequestId: input.providerRequestId,
    retryAfter: input.retryAfter,
  })
  const responseId = readChatFirstSuccessGenerationId(input.responseId)
  const nextActions = providerFailureNextActions(
    providerFailure.provider_failure_kind,
    recoveryKind,
    input.modelId,
    input.t,
  )

  return {
    copied_from: 'chat',
    created_at: new Date().toISOString(),
    endpoint: '/v1/chat/completions',
    error_code: errorCode,
    error_message: input.errorMessage,
    first_response_status: 'blocked',
    http_status: input.httpStatus,
    model: input.modelId,
    ...(input.modelInstanceId ? { model_instance_id: input.modelInstanceId } : {}),
    next_fix:
      providerFailureNextFix(
        providerFailure.provider_failure_kind,
        providerFailure.retry_after,
        input.t,
      ) ?? failureNextFix(recoveryKind, input.t),
    next_actions: responseId
      ? [
          {
            href: buildChatFirstSuccessDashboardHref(responseId, 'usage'),
            label: input.t('chat.openActivity'),
          },
          ...nextActions,
        ]
      : nextActions,
    object: 'chat_failure_recovery',
    provider_blocker_code: input.providerPreflight?.blocker_code ?? null,
    provider_failure_kind: providerFailure.provider_failure_kind,
    provider_request_id: providerFailure.provider_request_id,
    provider_runtime_repair: createProviderRuntimeRepair({
      kind: recoveryKind,
      modelId: input.modelId,
      providerPreflight: input.providerPreflight,
      t: input.t,
    }),
    provider_recovery_actions: input.providerPreflight?.recovery_actions ?? [],
    response_id: responseId,
    provider_runtime_status: input.providerPreflight?.status ?? null,
    recovery_kind: recoveryKind,
    retry_after: providerFailure.retry_after,
    retry_available: providerFailure.retryable,
    retryable: providerFailure.retryable,
    retry_prompt_source: 'last_user_message',
    room_id: input.roomId,
    ...(input.streamDiagnostics ? { stream_diagnostics: input.streamDiagnostics } : {}),
  }
}

function persistFailureRecovery(recovery: ChatFailureRecovery, storageKey: string) {
  window.localStorage.setItem(
    storageKey,
    JSON.stringify(recovery),
  )
}

function createProviderRuntimeRepair(input: {
  kind: ChatFailureKind
  modelId: string
  providerPreflight: ChatProviderPreflight['providers'][number] | null
  t: (key: string) => string
}): ChatFailureRecovery['provider_runtime_repair'] {
  const fallbackAction =
    input.kind === 'provider_not_configured'
      ? {
          href: '/dashboard#providers',
          label: input.t('chat.providerRuntimeRepairConfigure'),
        }
      : input.kind === 'rate_limited'
        ? {
            href: '/dashboard#api-keys',
            label: input.t('chat.providerRuntimeRepairLimits'),
          }
        : {
            href: `/api/providers/preflight?model=${encodeURIComponent(input.modelId)}`,
            label: input.t('chat.providerRuntimeRepairRefresh'),
          }
  const primaryAction =
    input.providerPreflight?.recovery_actions?.[0] ?? fallbackAction
  const needsProviderConfig =
    input.kind === 'provider_not_configured' ||
    input.providerPreflight?.status === 'upstream_auth_failed'

  return {
    blocker_code: input.providerPreflight?.blocker_code ?? null,
    configured: input.providerPreflight?.configured ?? null,
    href: needsProviderConfig ? '/dashboard#providers' : primaryAction.href,
    label: needsProviderConfig
      ? input.t('chat.providerRuntimeRepairConfigure')
      : primaryAction.label,
    message:
      input.providerPreflight?.message ??
      input.t('chat.providerRuntimeRepairUnknown'),
    object: 'chat_provider_runtime_repair',
    provider: input.providerPreflight?.provider ?? null,
    status: input.providerPreflight?.status ?? null,
    status_code: input.providerPreflight?.status_code ?? null,
  }
}

function createRetryContext(
  recovery: ChatFailureRecovery,
  content: string,
  current: ChatRetryRequestContext | null,
): ChatRetryRequestContext {
  return {
    attempt:
      current?.room_id === recovery.room_id && current.error_code === recovery.error_code
        ? current.attempt + 1
        : 1,
    content,
    error_code: recovery.error_code,
    model: recovery.model,
    object: 'chat_retry_request_context',
    room_id: recovery.room_id,
    source: 'failure_recovery',
  }
}

function findLastUserPrompt(room: ChatRoom | undefined) {
  const message = room?.messages
    .slice()
    .reverse()
    .find((item) => item.role === 'user' && item.content.trim())

  return message?.content.trim() ?? null
}

function classifyChatFailure(input: {
  errorCode: string
  errorMessage: string
  httpStatus: number
  providerBlockerCode?: string | null
  providerStatus?: string | null
}): ChatFailureKind {
  const code = input.errorCode.toLowerCase()
  const message = input.errorMessage.toLowerCase()
  const providerStatus = input.providerStatus?.toLowerCase() ?? ''
  const providerBlockerCode = input.providerBlockerCode?.toLowerCase() ?? ''

  if (
    code.includes('api_key') ||
    code.includes('invalid_key') ||
    input.httpStatus === 401 ||
    input.httpStatus === 403
  ) {
    return code.includes('model_not_allowed') || message.includes('model_not_allowed')
      ? 'model_scope'
      : 'api_key_invalid'
  }

  if (code.includes('model_not_allowed') || message.includes('model_not_allowed')) {
    return 'model_scope'
  }

  if (
    code.includes('provider_not_configured') ||
    providerStatus === 'provider_not_configured' ||
    providerBlockerCode === 'provider_not_configured' ||
    providerStatus === 'upstream_auth_failed' ||
    providerBlockerCode === 'upstream_auth_failed' ||
    input.httpStatus === 501
  ) {
    return 'provider_not_configured'
  }

  if (
    code.includes('rate') ||
    providerStatus === 'upstream_rate_limited' ||
    providerBlockerCode === 'upstream_rate_limited' ||
    input.httpStatus === 429
  ) {
    return 'rate_limited'
  }

  if (
    code.includes('upstream') ||
    code.includes('network') ||
    providerStatus === 'upstream_unhealthy' ||
    providerStatus === 'upstream_unreachable' ||
    providerBlockerCode === 'upstream_unhealthy' ||
    providerBlockerCode === 'upstream_unreachable' ||
    message.includes('upstream') ||
    message.includes('timeout') ||
    input.httpStatus === 0 ||
    input.httpStatus === 500 ||
    input.httpStatus === 502 ||
    input.httpStatus === 503 ||
    input.httpStatus === 504
  ) {
    return 'upstream_unreachable'
  }

  return 'unknown'
}

function formatChatFailureMessage(
  recovery: ChatFailureRecovery,
  t: (key: string) => string,
) {
  return [
    failureTitle(recovery.recovery_kind, t),
    failureBody(recovery.recovery_kind, t),
    `${t('chat.failureCode')}: ${recovery.error_code}`,
    `${t('chat.failureMessage')}: ${recovery.error_message}`,
  ].join('\n\n')
}

function failureTitle(kind: ChatFailureKind, t: (key: string) => string) {
  return t(`chat.failureTitle.${kind}`)
}

function failureBody(kind: ChatFailureKind, t: (key: string) => string) {
  return t(`chat.failureBody.${kind}`)
}

function failureNextFix(kind: ChatFailureKind, t: (key: string) => string) {
  return t(`chat.failureNextFix.${kind}`)
}

function failureNextActions(
  kind: ChatFailureKind,
  modelId: string,
  t: (key: string) => string,
) {
  if (kind === 'api_key_invalid') {
    return [
      {
        href: '/dashboard#api-key-create',
        label: t('chat.failureAction.createKey'),
      },
      {
        href: `/playground?model=${encodeURIComponent(modelId)}`,
        label: t('chat.failureAction.openPlayground'),
      },
    ]
  }

  if (kind === 'model_scope') {
    return [
      {
        href: '/dashboard#api-keys',
        label: t('chat.failureAction.repairScope'),
      },
      {
        href: `/models?query=${encodeURIComponent(modelId)}`,
        label: t('chat.failureAction.reviewModel'),
      },
    ]
  }

  if (kind === 'provider_not_configured' || kind === 'upstream_unreachable') {
    return [
      {
        href: '/api-reference',
        label: t('chat.failureAction.openApiReference'),
      },
      {
        href: '/status',
        label: t('chat.failureAction.openStatus'),
      },
    ]
  }

  if (kind === 'rate_limited') {
    return [
      {
        href: '/dashboard#api-keys',
        label: t('chat.failureAction.reviewLimits'),
      },
      {
        href: '/billing',
        label: t('chat.failureAction.openBilling'),
      },
    ]
  }

  return [
    {
      href: '/playground',
      label: t('chat.failureAction.openPlayground'),
    },
    {
      href: '/support',
      label: t('chat.failureAction.openSupport'),
    },
  ]
}

function providerFailureNextFix(
  kind: ProviderFailureKind | null,
  retryAfter: string | null,
  t: (key: string) => string,
) {
  if (!kind) return null

  return t(`chat.providerFailureNextFix.${kind}`).replace(
    '{retry_after}',
    retryAfter ?? 'n/a',
  )
}

function providerFailureNextActions(
  providerKind: ProviderFailureKind | null,
  recoveryKind: ChatFailureKind,
  modelId: string,
  t: (key: string) => string,
) {
  if (providerKind === 'payment_required') {
    return [
      { href: '/dashboard#billing', label: t('chat.failureAction.openBilling') },
      { href: '/dashboard#api-keys', label: t('chat.failureAction.reviewLimits') },
    ]
  }

  if (providerKind === 'provider_quota') {
    return [
      { href: '/dashboard#byok', label: t('chat.failureAction.openByok') },
      { href: '/dashboard#providers', label: t('chat.failureAction.refreshProvider') },
    ]
  }

  return failureNextActions(recoveryKind, modelId, t)
}
