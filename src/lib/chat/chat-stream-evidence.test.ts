import { describe, expect, it, vi } from 'vitest'
import {
  readChatCompletionStream,
  validateChatCompletionStream,
} from './use-chat-completion'

const wire =
  ': keepalive\n\ndata: {"choices":[{"delta":{"content":"Private output 世界"}}]}\n\ndata: invalid-json\n\n'
const headers = {
  'content-type': 'text/event-stream; charset=utf-8; private=secret-header',
  'content-encoding': 'gzip',
  'x-generation-id': 'generation-local-1',
  authorization: 'Bearer secret-header',
}

describe('Local Chat stream evidence', () => {
  it('counts received bytes and parsed data events without retaining body or extra headers', async () => {
    const result = await readChatCompletionStream(
      new Response(wire, { headers }),
      { onContent: vi.fn() },
    )
    expect(result.stream_diagnostics).toEqual({
      received_bytes: new TextEncoder().encode(wire).byteLength,
      data_event_count: 2,
      parsed_json_count: 1,
      done_received: false,
      content_type: 'text/event-stream',
      content_encoding: 'gzip',
      transport_error: null,
    })
    expect(result.response_id).toBe('generation-local-1')
    expect(validateChatCompletionStream(result)).toMatchObject({
      code: 'incomplete_stream_response',
    })
    expect(JSON.stringify(result.stream_diagnostics)).not.toMatch(
      /Private output|secret-header|authorization/,
    )
  })

  it.each([
    [
      new Error('https://private.invalid/?key=secret-url'),
      'read_failed',
      'network_error',
    ],
    [
      new DOMException('secret-abort-message', 'AbortError'),
      'aborted',
      'request_cancelled',
    ],
  ])(
    'retains safe partial evidence when reader.read throws (%#)',
    async (error, transportError, code) => {
      let reads = 0
      const response = new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            if (reads++ === 0)
              controller.enqueue(new TextEncoder().encode(wire))
            else controller.error(error)
          },
        }),
        { headers },
      )
      const result = await readChatCompletionStream(response, {
        onContent: vi.fn(),
      })
      expect(result.content).toBe('Private output 世界')
      expect(result.usage).toBeUndefined()
      expect(result.response_id).toBe('generation-local-1')
      expect(result.stream_diagnostics).toMatchObject({
        received_bytes: new TextEncoder().encode(wire).byteLength,
        parsed_json_count: 1,
        transport_error: transportError,
      })
      expect(validateChatCompletionStream(result)).toMatchObject({
        code,
        ok: false,
      })
      expect(JSON.stringify(validateChatCompletionStream(result))).not.toMatch(
        /secret|private.invalid/,
      )
    },
  )

  it('counts DONE separately from JSON and preserves absent usage', async () => {
    const result = await readChatCompletionStream(
      new Response(wire + 'data: [DONE]\n\n', { headers }),
      { onContent: vi.fn() },
    )
    expect(result.stream_diagnostics).toMatchObject({
      data_event_count: 3,
      parsed_json_count: 1,
      done_received: true,
    })
    expect(result.usage).toBeUndefined()
  })

  it('maps unknown header values to fixed categories', async () => {
    const result = await readChatCompletionStream(
      new Response(null, {
        headers: {
          'content-type': 'private/secret-header',
          'content-encoding': 'secret-encoding',
        },
      }),
      { onContent: vi.fn() },
    )
    expect(result.stream_diagnostics).toMatchObject({
      received_bytes: 0,
      content_type: 'other',
      content_encoding: 'other',
      transport_error: null,
    })
  })

  it('does not turn a read failure after DONE into a completed request', async () => {
    let reads = 0
    const response = new Response(
      new ReadableStream<Uint8Array>({
        pull(controller) {
          if (reads++ === 0)
            controller.enqueue(
              new TextEncoder().encode(wire + 'data: [DONE]\n\n'),
            )
          else controller.error(new Error('private transport details'))
        },
      }),
      { headers },
    )
    const result = await readChatCompletionStream(response, {
      onContent: vi.fn(),
    })
    expect(result.stream_diagnostics).toMatchObject({
      done_received: true,
      transport_error: 'read_failed',
    })
    expect(validateChatCompletionStream(result)).toMatchObject({
      ok: false,
      code: 'network_error',
    })
  })
})
