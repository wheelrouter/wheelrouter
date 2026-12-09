export type ResponsesStreamUsage = {
  promptTokens: number
  completionTokens: number
  totalTokens: number
  cachedTokens: number
}

export type ResponsesStreamOutcome = {
  status: 'completed' | 'incomplete' | 'failed' | 'cancelled' | 'interrupted'
  usage: ResponsesStreamUsage | null
  errorMessage?: string
}

/** Transfer the opened provider body to the response only after initialization succeeds. */
export async function initializeResponsesResponse(input: {
  upstream: Response
  abortUpstream: () => void
  initialize: () => Promise<Response>
}) {
  try {
    return await input.initialize()
  } catch (error) {
    input.abortUpstream()
    await input.upstream.body?.cancel().catch(() => undefined)
    throw error
  }
}

/** Native Responses events, with a single accounting boundary at the terminal event. */
export function createResponsesStreamResponse(
  upstream: Response,
  input: {
    generationId: string
    modelId: string
    signal?: AbortSignal
    abortUpstream?: () => void
    onOutcome: (outcome: ResponsesStreamOutcome) => Promise<void>
  },
) {
  const reader = upstream.body?.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const encoder = new TextEncoder()
  let buffer = ''
  let finished = false
  let cancelled = false
  let closed = false
  let sequence = 0
  let finalization: Promise<void> | undefined
  let controller: ReadableStreamDefaultController<Uint8Array>
  const close = () => {
    if (!closed) {
      closed = true
      controller.close()
    }
  }
  const finish = (outcome: ResponsesStreamOutcome) => {
    if (finalization) return finalization
    finished = true
    input.signal?.removeEventListener('abort', onAbort)
    finalization = Promise.resolve().then(() => input.onOutcome(outcome))
    return finalization
  }
  const stopProvider = async () => {
    input.abortUpstream?.()
    await reader?.cancel().catch(() => undefined)
  }
  const emit = (type: string, payload: Record<string, unknown>) => {
    controller.enqueue(
      encoder.encode(`event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`),
    )
  }
  const emitError = (code: string) =>
    emit('error', {
      type: 'error',
      code,
      message: 'The response stream could not be completed.',
      param: null,
      sequence_number: sequence++,
    })
  const onAbort = () => {
    if (finished) return
    cancelled = true
    void finish({
      status: 'cancelled',
      usage: null,
      errorMessage: 'client_cancelled',
    })
      .catch(() => undefined)
      .finally(close)
    void stopProvider()
  }

  const body = new ReadableStream<Uint8Array>({
    start(value) {
      controller = value
      input.signal?.addEventListener('abort', onAbort, { once: true })
      if (input.signal?.aborted) onAbort()
    },
    async cancel() {
      cancelled = true
      closed = true
      await Promise.allSettled([
        stopProvider(),
        finish({
          status: 'cancelled',
          usage: null,
          errorMessage: 'client_cancelled',
        }),
      ])
    },
    async pull() {
      if (finished) return
      try {
        for (;;) {
          const delimiter = /\r?\n\r?\n/.exec(buffer)
          const frameEnd = delimiter?.index ?? buffer.length
          if (encoder.encode(buffer.slice(0, frameEnd)).byteLength > 1_048_576)
            throw new Error('stream_frame_too_large')
          if (!delimiter) {
            const chunk = await reader?.read()
            if (finished) return
            if (!chunk || chunk.done) throw new Error('stream_incomplete')
            buffer += decoder.decode(chunk.value, { stream: true })
            continue
          }
          const frame = buffer.slice(0, delimiter.index)
          buffer = buffer.slice(delimiter.index + delimiter[0].length)
          const lines = frame.split(/\r?\n/)
          const data = lines
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).replace(/^ /, ''))
            .join('\n')
          if (!data || data === '[DONE]') continue
          const parsed: unknown = JSON.parse(data)
          if (!isRecord(parsed) || typeof parsed.type !== 'string')
            throw new Error('invalid_stream_event')
          const eventName = lines
            .find((line) => line.startsWith('event:'))
            ?.slice(6)
            .trim()
          if (eventName && eventName !== parsed.type)
            throw new Error('invalid_stream_event')
          if (
            typeof parsed.sequence_number === 'number' &&
            Number.isSafeInteger(parsed.sequence_number)
          ) {
            sequence = Math.max(sequence, parsed.sequence_number + 1)
          }
          if (isRecord(parsed.response)) {
            parsed.response = {
              ...parsed.response,
              gateway_generation_id: input.generationId,
              upstream_model: parsed.response.model,
              model: input.modelId,
            }
          }
          const terminal = terminalStatus(parsed.type)
          if (terminal) {
            if (
              parsed.type !== 'error' &&
              (!isRecord(parsed.response) ||
                typeof parsed.response.id !== 'string' ||
                !parsed.response.id ||
                parsed.response.status !== terminal)
            )
              throw new Error('invalid_stream_terminal')
            const usage = isRecord(parsed.response)
              ? readUsage(parsed.response.usage)
              : null
            if (!usage && isRecord(parsed.response))
              parsed.response.usage = null
            if (terminal === 'failed') {
              // Upstream diagnostic messages can contain credentials or infrastructure details.
              if (isRecord(parsed.response))
                parsed.response.error = {
                  code: 'server_error',
                  message: 'Upstream provider request failed.',
                }
              if (parsed.type === 'error') {
                parsed.code = 'server_error'
                parsed.message = 'Upstream provider request failed.'
                parsed.param = null
              } else {
                delete parsed.code
                delete parsed.message
              }
              delete parsed.error
            }
            await finish({
              status: terminal,
              usage,
              ...(terminal === 'failed'
                ? { errorMessage: 'provider_stream_failed' }
                : {}),
            })
            if (cancelled) return
            emit(parsed.type, parsed)
            close()
            await stopProvider()
            return
          }
          emit(parsed.type, parsed)
          return
        }
      } catch {
        if (cancelled) return
        // Neither truncated output nor absent usage is evidence of zero cost.
        if (!finished) {
          await finish({
            status: 'interrupted',
            usage: null,
            errorMessage: 'stream_interrupted',
          }).catch(() => undefined)
          emitError('stream_interrupted')
        } else {
          emitError('gateway_accounting_unavailable')
        }
        close()
        await stopProvider()
      }
    },
  })
  const headers = new Headers(upstream.headers)
  headers.delete('content-length')
  headers.delete('content-encoding')
  headers.set('content-type', 'text/event-stream; charset=utf-8')
  headers.set('cache-control', 'no-cache, no-transform')
  headers.set('x-gateway-streaming', 'true')
  headers.set('x-generation-id', input.generationId)
  return new Response(body, { status: upstream.status, headers })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function terminalStatus(
  type: string,
): 'completed' | 'incomplete' | 'failed' | undefined {
  if (type === 'response.completed') return 'completed'
  if (type === 'response.incomplete') return 'incomplete'
  if (type === 'response.failed' || type === 'error') return 'failed'
}

function readUsage(value: unknown): ResponsesStreamUsage | null {
  if (!isRecord(value)) return null
  const input = value.input_tokens
  const output = value.output_tokens
  const total = value.total_tokens
  const cached = isRecord(value.input_tokens_details)
    ? (value.input_tokens_details.cached_tokens ?? 0)
    : 0
  if (
    !isCount(input) ||
    !isCount(output) ||
    !isCount(total) ||
    !isCount(cached) ||
    total !== input + output ||
    cached > input
  )
    return null
  return {
    promptTokens: input,
    completionTokens: output,
    totalTokens: total,
    cachedTokens: cached,
  }
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}
