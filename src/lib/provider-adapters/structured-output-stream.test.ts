import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { executeChatCompletionRoute } from '#/lib/provider-adapters/chat-completions.server'
import { attachStreamingUsageFinalizer } from '#/lib/ai/chat-completions-api.server'
import { gatewayModels } from '#/lib/ai/models'

const boundary = vi.hoisted(() => ({ fetch: vi.fn(), settle: vi.fn(), trace: vi.fn(), update: vi.fn(), set: vi.fn(), where: vi.fn() }))
vi.mock('undici', () => ({ fetch: boundary.fetch, ProxyAgent: class {} }))
vi.mock('#/lib/credits.server', () => ({ finalizeStreamingUsageBilling: boundary.settle }))
vi.mock('#/lib/observability-delivery.server', () => ({ scheduleObservabilityTraceEvent: boundary.trace }))
vi.mock('#/db', () => ({
  db: { update: boundary.update },
  // The Chat billing path now shares the authenticated runtime, whose module
  // initialization passes the schema namespace to Better Auth.
  schema: {},
}))

const encoder = new TextEncoder()
const format = { type: 'json_schema', json_schema: { name: 'answer', schema: {
  type: 'object', properties: { answer: { type: 'integer' } }, required: ['answer'], additionalProperties: false,
} } }
const usage = { prompt_tokens: 2, completion_tokens: 3, total_tokens: 5 }
const input = { apiKeyHash: 'key', generationId: 'generation', isByok: false, model: gatewayModels[0], provider: 'openai', startedAt: 0, statusCode: 200, userId: 'user' }

function event(value: unknown) { return `data: ${typeof value === 'string' ? value : JSON.stringify(value)}\n\n` }
function chunk(content: string, finish: string | null = null) {
  return { id: 'upstream', choices: [{ index: 0, delta: { content }, finish_reason: finish }] }
}
async function adapt(source: ReadableStream<Uint8Array> | string | null, responseFormat: object = format, signal?: AbortSignal, contentType = 'text/event-stream') {
  boundary.fetch.mockResolvedValue(new Response(source, { headers: { 'content-type': contentType } }))
  return executeChatCompletionRoute({
    body: { model: gatewayModels[0].id, messages: [{ role: 'user', content: 'Answer' }], stream: true, response_format: responseFormat },
    gatewayModelId: gatewayModels[0].id,
    route: { provider: 'openai', upstreamModel: 'gpt-4.1-mini' },
    byokCredential: { apiKey: 'fixture-key' },
    signal,
  })
}
beforeEach(() => {
  vi.clearAllMocks()
  boundary.settle.mockResolvedValue(undefined)
  boundary.trace.mockResolvedValue(undefined)
  boundary.update.mockReturnValue({ set: boundary.set })
  boundary.set.mockReturnValue({ where: boundary.where })
  boundary.where.mockResolvedValue(undefined)
})
afterEach(() => vi.unstubAllGlobals())

describe('structured Chat streaming at the provider and accounting boundaries', () => {
  it('cancels an upstream that remains open after a UTF-8 decoding failure', async () => {
    const cancel = vi.fn()
    const response = await adapt(new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array([0xc3, 0x28])) },
      cancel,
    }))
    const wire = await attachStreamingUsageFinalizer(response, input).text()
    expect(wire).toContain('"finish_reason":"error"')
    expect(cancel).toHaveBeenCalledOnce()
    expect(boundary.settle).not.toHaveBeenCalled()
    expect(boundary.set).toHaveBeenCalledWith(expect.objectContaining({ statusCode: '502' }))
  })

  it('accepts a complete tool call assembled from argument fragments', async () => {
    const toolChunk = (tool: unknown, finish: string | null) => event({ choices: [{ index: 0, delta: { tool_calls: [tool] }, finish_reason: finish }] })
    const response = await adapt(toolChunk({ index: 0, id: 'call-1', function: { name: 'lookup', arguments: '{"q":' } }, null) + toolChunk({ index: 0, function: { arguments: '"hi"}' } }, 'tool_calls') + event('[DONE]'))
    expect((await response.text()).includes('"status":"not_applicable"')).toBe(true)
  })

  it('finalizes an explicitly reported zero usage rather than treating it as unknown', async () => {
    const response = await adapt(event(chunk('{"answer":42}', 'stop')) + event({ choices: [], usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 } }) + event('[DONE]'))
    await attachStreamingUsageFinalizer(response, input).text()
    expect(boundary.settle).toHaveBeenCalledWith(expect.objectContaining({ costMicroUsd: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 }))
    expect(boundary.update).not.toHaveBeenCalled()
  })

  it.each([true, false])('still rejects an oversized individual frame (terminated=%s)', async (terminated) => {
    const frame = event({ choices: [], padding: 'x'.repeat(2_097_153) })
    const response = await adapt(terminated ? frame : frame.trimEnd())
    expect((await response.text()).includes('structured_output_limit_exceeded')).toBe(true)
  })

  it('rejects JSON fallback for a request that requires structured streaming', async () => {
    const response = await adapt(JSON.stringify({ choices: [{ message: { content: '{"answer":42}' } }] }), format, undefined, 'application/json')
    expect(response.status).toBe(502)
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'structured_output_invalid_stream' } })
  })

  it.each([
    { index: 0, id: 'call-1', function: { name: 'lookup', arguments: '{' } },
    { index: 0, id: 'call-1', function: { arguments: '{}' } },
    { index: 0, function: { name: 'lookup', arguments: '{}' } },
  ])('does not exempt an incomplete tool call from validation (%j)', async (tool) => {
    const response = await adapt(event({ choices: [{ index: 0, delta: { tool_calls: [tool] }, finish_reason: 'tool_calls' }] }) + event('[DONE]'))
    const wire = await response.text()
    expect(wire.includes('"status":"not_applicable"')).toBe(false)
    expect(wire.includes('structured_output_invalid_tool_call')).toBe(true)
  })

  it('keeps terminal finish, usage, and DONE in protocol order', async () => {
    const response = await adapt(event(chunk('{"answer":42}', 'stop')) + event({ choices: [], usage }) + event('[DONE]'))
    const wire = await response.text()
    expect(wire.indexOf('"finish_reason":"stop"')).toBeLessThan(wire.indexOf('"usage"'))
    expect(wire.indexOf('"usage"')).toBeLessThan(wire.indexOf('[DONE]'))
  })

  it('rejects an extra empty-string property when additional properties are forbidden', async () => {
    const response = await adapt(event(chunk('{"answer":42,"":true}', 'stop')) + event('[DONE]'))
    expect((await response.text()).includes('structured_output_schema_mismatch')).toBe(true)
  })

  it('rejects malformed UTF-8 instead of verifying replacement text', async () => {
    const wire = event(chunk('{"value":"BAD"}', 'stop')) + event('[DONE]')
    const [prefix, suffix] = wire.split('BAD')
    const bytes = new Uint8Array([...encoder.encode(prefix), 0xc3, 0x28, ...encoder.encode(suffix)])
    const response = await adapt(new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close() } }), { type: 'json_object' })
    const result = await response.text()
    expect(result.includes('"status":"verified"')).toBe(false)
    expect(result.includes('"finish_reason":"error"')).toBe(true)
  })

  it.each([undefined, { total_tokens: 5 }, { prompt_tokens: 2 }, { prompt_tokens: -1, completion_tokens: 3 }])('leaves truncated streams with missing or unreliable usage pending (%j)', async (unreliableUsage) => {
    const response = await adapt(event(chunk('{"answer":')) + (unreliableUsage ? event({ choices: [], usage: unreliableUsage }) : ''))
    await attachStreamingUsageFinalizer(response, input).text()
    expect(boundary.settle).not.toHaveBeenCalled()
    expect(boundary.set).toHaveBeenCalledWith(expect.objectContaining({ statusCode: '502', finishReason: 'error' }))
    const update = boundary.set.mock.calls[0]?.[0]
    expect(update).not.toHaveProperty('costMicroUsd')
    expect(update).not.toHaveProperty('streamAccountingState')
    expect(update).not.toHaveProperty('streamAccountingClosedAt')
  })

  it('keeps cancellation without usage pending instead of settling zero', async () => {
    const response = await adapt(new ReadableStream({ start(controller) { controller.enqueue(encoder.encode(event(chunk('{"answer":')))) } }))
    const reader = attachStreamingUsageFinalizer(response, input).body!.getReader()
    await reader.read()
    await reader.cancel()
    expect(boundary.settle).not.toHaveBeenCalled()
    expect(boundary.set).toHaveBeenCalledWith(expect.objectContaining({ statusCode: '499', finishReason: 'cancelled', errorMessage: 'client_cancelled' }))
  })

  it('accepts one large network chunk containing many individually bounded SSE frames', async () => {
    const frames = event({ choices: [], padding: 'x'.repeat(32_000) }).repeat(70)
    const response = await adapt(frames + event(chunk('{"answer":42}', 'stop')) + event({ choices: [], usage }) + event('[DONE]'))
    const wire = await attachStreamingUsageFinalizer(response, input).text()
    expect(wire.includes('structured_output_limit_exceeded')).toBe(false)
    expect(wire.includes('"status":"verified"')).toBe(true)
    expect(boundary.settle).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 200, promptTokens: 2, completionTokens: 3 }))
  })

  it('redacts provider error details from SSE output and accounting', async () => {
    const secret = 'Bearer fixture-provider-secret'
    const response = await adapt(event({ error: { message: `Failed authorization: ${secret}`, metadata: { credential: secret } }, choices: [], usage }) + event('[DONE]'))
    const wire = await attachStreamingUsageFinalizer(response, input).text()
    expect(wire.includes(secret)).toBe(false)
    expect(wire).toContain('The provider response stream failed.')
    expect(boundary.settle).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 502, errorMessage: 'The provider response stream failed.', promptTokens: 2, completionTokens: 3 }))
  })

  it('never forwards a success finish reason from a malformed choice', async () => {
    const response = await adapt(event({ choices: [{ index: '0', delta: { content: '{"answer":42}' }, finish_reason: 'stop' }] }) + event('[DONE]'))
    const wire = await response.text()
    expect(wire).not.toContain('"finish_reason":"stop"')
    expect(wire).toContain('"code":"structured_output_invalid_stream"')
  })

  it('rejects unsupported provider response protocols for structured streaming', async () => {
    const response = await adapt('not JSON or SSE', format, undefined, 'text/plain')
    expect(response.status).toBe(502)
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'structured_output_invalid_stream' } })
  })

  it('rejects an absent SSE body instead of finalizing it as successful', async () => {
    const response = await adapt(null)
    expect(response.status).toBe(502)
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'structured_output_incomplete' } })
  })

  it.each([
    [{ type: ['object', 'null'], required: ['answer'] }, '{}'],
    [{ type: ['array', 'null'], items: { type: 'integer' } }, '["bad"]'],
    [{ type: 'object', required: ['toString'] }, '{}'],
  ])('enforces accepted nested/type-union constraints without inherited properties', async (schema, content) => {
    const response = await adapt(event(chunk(content, 'stop')) + event('[DONE]'), { type: 'json_schema', json_schema: { name: 'response', schema } })
    expect(response.status).toBe(200)
    const wire = await response.text()
    expect(wire).toContain('"code":"structured_output_schema_mismatch"')
    expect(wire).not.toContain('"status":"verified"')
  })

  it.each(['minimum', 'pattern', '$ref', 'anyOf', 'format'])('rejects unsupported schema constraint %s before dispatch', async (keyword) => {
    const response = await adapt('', { type: 'json_schema', json_schema: { name: 'response', schema: { type: 'object', [keyword]: keyword === 'anyOf' ? [] : 'unsupported' } } })
    expect(response.status).toBe(400)
    expect(boundary.fetch).not.toHaveBeenCalled()
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'unsupported_streaming_json_schema' } })
  })

  it('rejects a tool-only stream exceeding the bounded choice mirror', async () => {
    const choices = Array.from({ length: 33 }, (_, index) => ({ index, delta: { tool_calls: [{ index: 0, id: `call-${index}`, type: 'function', function: { name: 'lookup', arguments: '{}' } }] }, finish_reason: 'tool_calls' }))
    const response = await adapt(event({ choices }) + event({ choices: [], usage }) + event('[DONE]'))
    const wire = await attachStreamingUsageFinalizer(response, input).text()
    expect(wire).toContain('"code":"structured_output_limit_exceeded"')
    expect(wire).not.toContain('"status":"not_applicable"')
  })

  it('applies the content mirror limit in UTF-8 bytes and preserves reported usage', async () => {
    const content = JSON.stringify({ answer: '你'.repeat(350_000) })
    const response = await adapt(event(chunk(content, 'stop')) + event({ choices: [], usage }) + event('[DONE]'))
    const wire = await attachStreamingUsageFinalizer(response, input).text()
    expect(wire).toContain('"code":"structured_output_limit_exceeded"')
    expect(wire).not.toContain('"status":"verified"')
    expect(boundary.settle).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 502, promptTokens: 2, completionTokens: 3, costMicroUsd: 6 }))
  })

  it('does not forward a provider-supplied verified marker before gateway validation', async () => {
    const response = await adapt(event({ ...chunk('{"answer":"wrong"}'), gateway_structured_output: { status: 'verified' } }) + event(chunk('', 'stop')) + event('[DONE]'))
    const wire = await response.text()
    expect(wire).not.toContain('"status":"verified"')
    expect(wire).toContain('"status":"rejected"')
  })

  it('aborts a pending upstream read and accounts the request as cancelled', async () => {
    const abort = new AbortController()
    const cancel = vi.fn()
    const response = await adapt(new ReadableStream({
      start(controller) { controller.enqueue(encoder.encode(event(chunk('{"answer":')) + event({ choices: [], usage }))) },
      cancel,
    }), format, abort.signal)
    const reader = attachStreamingUsageFinalizer(response, input).body!.getReader()
    await reader.read()
    abort.abort()
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce())
    let tail = ''
    while (true) { const next = await reader.read(); if (next.done) break; tail += new TextDecoder().decode(next.value) }
    expect(tail).toContain('"code":"request_cancelled"')
    expect(boundary.settle).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 499, finishReason: 'error', promptTokens: 2, completionTokens: 3 }))
  })

  it.each([
    ['{"answer":"wrong"}', 'stop', true, 'structured_output_schema_mismatch'],
    ['{"answer":', 'stop', true, 'structured_output_not_json'],
    ['{"answer":42}', 'length', true, 'structured_output_incomplete'],
    ['{"answer":42}', 'stop', false, 'structured_output_incomplete'],
  ] as const)('rejects invalid or truncated output (%s, %s, done=%s) and retains measured billing', async (content, finish, done, code) => {
    const response = await adapt(event(chunk(content, finish)) + event({ choices: [], usage }) + (done ? event('[DONE]') : ''))
    const wire = await attachStreamingUsageFinalizer(response, input).text()
    expect(wire).toContain(`"code":"${code}"`)
    expect(wire).toContain('"finish_reason":"error"')
    expect(wire).not.toContain('"finish_reason":"stop"')
    expect(wire).not.toContain('"status":"verified"')
    expect(boundary.settle).toHaveBeenCalledOnce()
    expect(boundary.settle).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 502, finishReason: 'error', promptTokens: 2, completionTokens: 3, totalTokens: 5, costMicroUsd: 6 }))
    expect(boundary.trace).toHaveBeenCalledWith(expect.objectContaining({ event: expect.objectContaining({ statusCode: 502 }) }))
  })

  it.each([
    [null, 'not_applicable'],
    ['{"answer":42}', 'verified'],
    ['{"answer":"wrong"}', 'rejected'],
  ])('handles tool calls with content %s as %s', async (content, status) => {
    const response = await adapt(event({ choices: [{ index: 0, delta: { content, tool_calls: [{ index: 0, id: 'call-1', type: 'function', function: { name: 'lookup', arguments: '{}' } }] }, finish_reason: 'tool_calls' }] }) + event({ choices: [], usage }) + event('[DONE]'))
    const wire = await attachStreamingUsageFinalizer(response, input).text()
    expect(wire).toContain('"tool_calls":[{')
    expect(wire).toContain(`"status":"${status}"`)
    expect(boundary.settle).toHaveBeenCalledWith(expect.objectContaining({ statusCode: status === 'rejected' ? 502 : 200 }))
  })

  it('propagates cancellation before terminal usage and keeps accounting recoverable', async () => {
    const cancel = vi.fn()
    const response = await adapt(new ReadableStream({
      start(controller) { controller.enqueue(encoder.encode(event(chunk('{"answer":')) + event({ choices: [], usage }))) },
      cancel,
    }))
    const reader = attachStreamingUsageFinalizer(response, input).body!.getReader()
    await reader.read()
    await reader.cancel('disconnected')
    expect(cancel).toHaveBeenCalledOnce()
    expect(boundary.settle).not.toHaveBeenCalled()
    expect(boundary.set).toHaveBeenCalledWith(expect.objectContaining({ statusCode: '499', finishReason: 'cancelled', errorMessage: 'client_cancelled' }))
  })

  it('forwards deltas before completion and verifies only the terminal result', async () => {
    let upstream!: ReadableStreamDefaultController<Uint8Array>
    const response = await adapt(new ReadableStream({ start(controller) { upstream = controller } }))
    expect(response.headers.get('x-gateway-structured-output')).toBe('pending')
    const metered = attachStreamingUsageFinalizer(response, input)
    const reader = metered.body!.getReader()
    upstream.enqueue(encoder.encode(event(chunk('{"answer":'))))
    const first = new TextDecoder().decode((await reader.read()).value)
    expect(first).toContain('{\\"answer\\":')
    expect(first).not.toContain('verified')
    expect(boundary.settle).not.toHaveBeenCalled()
    upstream.enqueue(encoder.encode(event(chunk('42}', 'stop')) + event({ choices: [], usage }) + event('[DONE]')))
    upstream.close()
    let tail = ''
    while (true) {
      const next = await reader.read()
      if (next.done) break
      tail += new TextDecoder().decode(next.value)
    }
    expect(tail).toContain('"status":"verified"')
    expect(tail.indexOf('"status":"verified"')).toBeLessThan(tail.indexOf('[DONE]'))
    expect(boundary.settle).toHaveBeenCalledOnce()
    expect(boundary.settle).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 200, finishReason: 'stop', promptTokens: 2, completionTokens: 3, totalTokens: 5 }))
  })
})
