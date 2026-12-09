import { describe, expect, it, vi } from 'vitest'

import {
  readChatCompletionStream,
  validateChatCompletionStream,
} from '#/lib/chat/use-chat-completion'

const contentEvent = 'data: {"choices":[{"delta":{"content":"Hello 世界"}}]}'
const usageEvent =
  'data: {"choices":[],"usage":{"prompt_tokens":2,"completion_tokens":3,"total_tokens":5}}'
const lineEndings = ['\n', '\r\n', '\r']

function responseFromBytes(wire: string, chunkSize: number) {
  const bytes = new TextEncoder().encode(wire)
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (let offset = 0; offset < bytes.length; offset += chunkSize) {
          controller.enqueue(bytes.slice(offset, offset + chunkSize))
        }
        controller.close()
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  )
}

describe('Chat SSE wire framing', () => {
  it.each(['', `${contentEvent}\n\n${usageEvent}\n\n`])(
    'reports the exact incomplete-stream failure when terminal evidence is absent (%#)',
    async (wire) => {
      const result = await readChatCompletionStream(
        responseFromBytes(wire, 1),
        {
          onContent: vi.fn(),
        },
      )
      expect(result.completed).toBe(false)
      expect(validateChatCompletionStream(result)).toMatchObject({
        ok: false,
        code: 'incomplete_stream_response',
      })
    },
  )

  it.each([
    ['LF', '\n'],
    ['CRLF', '\r\n'],
    ['CR', '\r'],
  ])(
    'accepts complete %s streams even when every byte arrives separately',
    async (_label, newline) => {
      const wire = [contentEvent, usageEvent, 'data: [DONE]', ''].join(
        newline + newline,
      )
      const result = await readChatCompletionStream(
        responseFromBytes(wire, 1),
        {
          onContent: vi.fn(),
        },
      )
      expect(validateChatCompletionStream(result)).toEqual({
        ok: true,
        generation_id: null,
      })
      expect(result.content).toBe('Hello 世界')
      expect(result.chunk_count).toBe(2)
    },
  )

  it('accepts a complete CR stream delivered in a single network chunk', async () => {
    const wire = [contentEvent, usageEvent, 'data: [DONE]', ''].join('\r\r')
    const result = await readChatCompletionStream(
      responseFromBytes(wire, 4096),
      {
        onContent: vi.fn(),
      },
    )
    expect(validateChatCompletionStream(result)).toEqual({
      ok: true,
      generation_id: null,
    })
  })

  it.each(
    lineEndings.flatMap((first) =>
      lineEndings
        .filter((second) => first !== '\r' || second !== '\n')
        .map((second) => [first, second]),
    ),
  )(
    'accepts mixed event boundaries %j + %j at every byte split',
    async (first, second) => {
      let source: ReadableStreamDefaultController<Uint8Array> | undefined
      const response = new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            source = controller
          },
        }),
      )
      const onContent = vi.fn()
      const read = readChatCompletionStream(response, { onContent })
      const encoder = new TextEncoder()
      for (const byte of encoder.encode(contentEvent + first + second)) {
        source!.enqueue(Uint8Array.of(byte))
      }
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(onContent).toHaveBeenCalledExactlyOnceWith('Hello 世界')
      source!.enqueue(encoder.encode(usageEvent + '\n\ndata: [DONE]\n\n'))
      source!.close()
      const result = await read
      expect(validateChatCompletionStream(result)).toEqual({
        ok: true,
        generation_id: null,
      })
      expect(result.content).toBe('Hello 世界')
      expect(result.chunk_count).toBe(2)
    },
  )

  it('waits for an empty line without splitting a fragmented CRLF into two lines', async () => {
    let source: ReadableStreamDefaultController<Uint8Array> | undefined
    const onContent = vi.fn()
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          source = controller
        },
      }),
    )
    const read = readChatCompletionStream(response, { onContent })
    const encoder = new TextEncoder()
    source!.enqueue(encoder.encode(contentEvent + '\r'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    source!.enqueue(encoder.encode('\n'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(onContent).not.toHaveBeenCalled()

    source!.enqueue(encoder.encode('\r'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(onContent).toHaveBeenCalledExactlyOnceWith('Hello 世界')
    source!.enqueue(
      encoder.encode('\n' + usageEvent + '\n\r\ndata: [DONE]\r\r'),
    )
    source!.close()
    expect(validateChatCompletionStream(await read).ok).toBe(true)
  })
})
