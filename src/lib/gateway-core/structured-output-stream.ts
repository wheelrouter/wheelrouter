import {
  checkStructuredOutputContent,
  type StructuredOutputSpec,
} from '#/lib/gateway-core/structured-output-conformance'

const MAX_MIRROR_BYTES = 1_048_576
const MAX_EVENT_BYTES = 2_097_152
const MAX_CHOICES = 32
type ToolCall = { id: string; name: string; arguments: string }
type Choice = { content: string; hasTools: boolean; finishReason: string | null; tools: Map<number, ToolCall> }
type Failure = { code: string; message: string; status?: number }

/** Deltas remain provisional and live; only terminal success waits for validation. */
export function verifyStructuredOutputStream(response: Response, spec: StructuredOutputSpec, signal?: AbortSignal) {
  if (!response.body) return response
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const encoder = new TextEncoder()
  const choices = new Map<number, Choice>()
  let buffer = ''
  let mirrorBytes = 0
  let ended = false
  let failure: Failure | null = null
  let envelope: Record<string, unknown> = {}
  let pendingUsage: Record<string, unknown> | null = null

  const abort = () => {
    if (ended) return
    failure = { code: 'request_cancelled', message: 'The request was cancelled.', status: 499 }
    void reader.cancel(signal?.reason).catch(() => undefined)
  }
  signal?.addEventListener('abort', abort, { once: true })
  if (signal?.aborted) abort()

  const fail = (code: string, message: string) => { failure ??= { code, message } }
  const serializeEvent = (value: unknown) => `data: ${typeof value === 'string' ? value : JSON.stringify(value)}\n\n`
  const emit = (controller: ReadableStreamDefaultController<Uint8Array>, value: unknown) => controller.enqueue(encoder.encode(serializeEvent(value)))
  const finish = (controller: ReadableStreamDefaultController<Uint8Array>, complete: boolean) => {
    if (!complete || choices.size === 0) fail('structured_output_incomplete', 'The structured response stream ended before completion.')
    for (const choice of choices.values()) {
      for (const tool of choice.tools.values()) {
        try {
          if (!tool.id.trim() || !tool.name.trim()) throw new Error('incomplete')
          JSON.parse(tool.arguments)
        } catch {
          fail('structured_output_invalid_tool_call', 'The provider returned an incomplete or malformed tool call.')
        }
      }
      if (!['stop', 'tool_calls', 'function_call'].includes(choice.finishReason ?? '')) {
        fail('structured_output_incomplete', 'The structured response did not finish normally.')
      } else if (choice.content.length > 0 || !choice.hasTools) {
        const result = checkStructuredOutputContent(choice.content, spec)
        if (!result.ok) fail(result.code, result.message)
      }
    }
    const terminal: unknown[] = []
    if (failure) {
      terminal.push({
        ...envelope,
        error: { ...failure, type: 'api_error' },
        choices: [{ index: 0, delta: {}, finish_reason: 'error' }],
        gateway_structured_output: { status: 'rejected' },
      })
    } else {
      terminal.push({
        ...envelope,
        choices: [...choices].map(([index, choice]) => ({ index, delta: {}, finish_reason: choice.finishReason })),
        gateway_structured_output: {
          status: [...choices.values()].every((choice) => !choice.content.length && choice.hasTools) ? 'not_applicable' : 'verified',
        },
      })
    }
    if (pendingUsage) terminal.push(pendingUsage)
    terminal.push('[DONE]')
    // Meter the terminal status and usage atomically before a client can stop
    // reading on the error frame. Wire order stays finish -> usage -> DONE.
    controller.enqueue(encoder.encode(terminal.map(serializeEvent).join('')))
    ended = true
    signal?.removeEventListener('abort', abort)
    controller.close()
  }

  const processEvent = (text: string, controller: ReadableStreamDefaultController<Uint8Array>) => {
    const payload = text.split(/\r\n|\n|\r/)
      .flatMap((line) => line.startsWith('data:') ? [line.slice(5).replace(/^ /, '')] : []).join('\n')
    if (!payload) {
      controller.enqueue(encoder.encode(`${text}\n\n`))
      return
    }
    if (payload.trim() === '[DONE]') { finish(controller, true); return }
    let record: unknown
    try { record = JSON.parse(payload) } catch {
      fail('structured_output_invalid_stream', 'The provider sent malformed JSON in its response stream.')
      return
    }
    if (!isRecord(record)) {
      fail('structured_output_invalid_stream', 'The provider sent an invalid response event.')
      return
    }
    for (const key of ['id', 'object', 'created', 'model']) {
      if (record[key] !== undefined) envelope[key] = record[key]
    }
    if (record.error) {
      fail('structured_output_upstream_error', 'The provider response stream failed.')
    }
    if (record.usage !== undefined) pendingUsage = { ...envelope, choices: [], usage: record.usage }
    const streamedChoices = Array.isArray(record.choices) ? record.choices : []
    const forwarded = streamedChoices.map((value) => {
      if (!isRecord(value) || !Number.isInteger(value.index) || Number(value.index) < 0) {
        fail('structured_output_invalid_stream', 'The provider sent an invalid choice index.')
        return isRecord(value) ? { ...value, finish_reason: null } : value
      }
      const index = Number(value.index)
      if (!choices.has(index) && choices.size >= MAX_CHOICES) {
        fail('structured_output_limit_exceeded', 'The structured response exceeded the gateway choice limit.')
        return { ...value, finish_reason: null }
      }
      const choice: Choice = choices.get(index) ?? { content: '', hasTools: false, finishReason: null, tools: new Map() }
      choices.set(index, choice)
      const delta = isRecord(value.delta) ? value.delta : {}
      if (typeof delta.content === 'string') {
        mirrorBytes += encoder.encode(delta.content).byteLength
        if (mirrorBytes > MAX_MIRROR_BYTES) {
          fail('structured_output_limit_exceeded', 'The structured response exceeded the gateway validation limit.')
        } else choice.content += delta.content
      }
      const tools = Array.isArray(delta.tool_calls) ? [...delta.tool_calls] : []
      if (isRecord(delta.function_call)) tools.push({ index: -1, id: 'legacy', function: delta.function_call })
      if (tools.length > 0) choice.hasTools = true
      for (const item of tools) {
        if (!isRecord(item) || !Number.isInteger(item.index) || Number(item.index) < (isRecord(delta.function_call) ? -1 : 0)) {
          fail('structured_output_invalid_tool_call', 'The provider returned an invalid tool call index.')
          continue
        }
        const toolIndex = Number(item.index)
        if (!choice.tools.has(toolIndex) && choice.tools.size >= 32) {
          fail('structured_output_limit_exceeded', 'The structured response exceeded the gateway tool call limit.')
          continue
        }
        const tool = choice.tools.get(toolIndex) ?? { id: '', name: '', arguments: '' }
        choice.tools.set(toolIndex, tool)
        const fn = isRecord(item.function) ? item.function : {}
        const fields = { id: item.id, name: fn.name, arguments: fn.arguments }
        for (const key of ['id', 'name', 'arguments'] as const) {
          const fragment = fields[key]
          if (fragment === undefined) continue
          if (typeof fragment !== 'string') {
            fail('structured_output_invalid_tool_call', 'The provider returned malformed tool call data.')
            continue
          }
          mirrorBytes += encoder.encode(fragment).byteLength
          if (mirrorBytes > MAX_MIRROR_BYTES) {
            fail('structured_output_limit_exceeded', 'The structured response exceeded the gateway validation limit.')
          } else tool[key] += fragment
        }
      }
      if (typeof value.finish_reason === 'string') choice.finishReason = value.finish_reason
      return { ...value, finish_reason: null }
    })
    // Preserve usage for the terminal packet even when content is rejected.
    const { gateway_structured_output: _untrustedVerification, error: _upstreamError, usage: _pendingUsage, ...forwardedRecord } = record
    if (!streamedChoices.length && record.usage !== undefined) return
    emit(controller, { ...forwardedRecord, choices: forwarded })
  }

  const body = new ReadableStream<Uint8Array>({
    async cancel(reason) {
      ended = true
      signal?.removeEventListener('abort', abort)
      await reader.cancel(reason)
    },
    async pull(controller) {
      try {
        const next = await reader.read()
        if (ended) return
        if (next.done) { finish(controller, false); return }
        buffer += decoder.decode(next.value, { stream: true })
        let separator = /\r\n\r\n|\n\n|\r\r/.exec(buffer)
        while (separator && !ended) {
          const frame = buffer.slice(0, separator.index)
          if (encoder.encode(frame).byteLength > MAX_EVENT_BYTES) {
            fail('structured_output_limit_exceeded', 'The provider response event exceeded the gateway validation limit.')
            finish(controller, false)
            break
          }
          processEvent(frame, controller)
          buffer = buffer.slice(separator.index + separator[0].length)
          separator = /\r\n\r\n|\n\n|\r\r/.exec(buffer)
        }
        if (!ended && encoder.encode(buffer).byteLength > MAX_EVENT_BYTES) {
          fail('structured_output_limit_exceeded', 'The provider response event exceeded the gateway validation limit.')
          finish(controller, false)
        }
        if (ended) await reader.cancel()
      } catch {
        if (!ended) {
          fail('structured_output_stream_failed', 'The provider response stream could not be read.')
          // A read/decode failure can leave the provider body open forever.
          // Release that upstream work before closing our error stream; a
          // concurrent downstream cancellation may close us while we wait.
          await reader.cancel('structured_output_stream_failed').catch(() => undefined)
          if (!ended) finish(controller, false)
        }
      }
    },
  })
  const headers = new Headers(response.headers)
  headers.set('x-gateway-structured-output', 'pending')
  headers.delete('content-length')
  return new Response(body, { status: response.status, statusText: response.statusText, headers })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
