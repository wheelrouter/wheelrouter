import { describe, expect, it } from 'vitest'

import { anthropicSseToOpenAiSse } from '#/lib/ai/providers/anthropic.server'

// Certification: the Anthropic Messages SSE → OpenAI chat.completion.chunk SSE
// transform preserves prompt tokens. Anthropic sends input_tokens only in
// `message_start`; the terminal usage chunk must carry prompt/completion/total
// so streamed Claude responses match the OpenAI streaming-usage contract that
// the OpenAI-compatible providers deliver via their own final usage chunk.

function anthropicStream(frames: Array<Record<string, unknown>>) {
  const encoder = new TextEncoder()
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`))
      }
      controller.close()
    },
  })
}

async function collect(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let out = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    out += decoder.decode(value, { stream: true })
  }
  return out
    .split('\n\n')
    .map((block) => block.replace(/^data: /, '').trim())
    .filter((raw) => raw && raw !== '[DONE]')
    .map((raw) => JSON.parse(raw) as Record<string, unknown>)
}

const META = { id: 'chatcmpl_test', created: 1234, model: 'anthropic/claude-sonnet-4' }

describe('anthropicSseToOpenAiSse — streaming usage', () => {
  it('carries prompt_tokens from message_start into the terminal usage chunk', async () => {
    const chunks = await collect(
      anthropicSseToOpenAiSse(
        anthropicStream([
          { type: 'message_start', message: { usage: { input_tokens: 42 } } },
          {
            type: 'content_block_delta',
            index: 0,
            delta: { type: 'text_delta', text: 'Hi' },
          },
          {
            type: 'message_delta',
            delta: { stop_reason: 'end_turn' },
            usage: { output_tokens: 7 },
          },
          { type: 'message_stop' },
        ]),
        META,
      ),
    )

    const finishChunk = chunks.find(
      (chunk) =>
        Boolean((chunk.choices as Array<{ finish_reason: string | null }>)[0]?.finish_reason),
    )!

    expect(chunks.find(chunk => (chunk.usage as { total_tokens?: number } | undefined)?.total_tokens === 49)?.usage).toMatchObject({
      prompt_tokens: 42,
      completion_tokens: 7,
      total_tokens: 49,
    })
    expect(
      (finishChunk.choices as Array<{ finish_reason: string }>)[0].finish_reason,
    ).toBe('stop')
  })

  it('streams text deltas as OpenAI content chunks', async () => {
    const chunks = await collect(
      anthropicSseToOpenAiSse(
        anthropicStream([
          { type: 'message_start', message: { usage: { input_tokens: 5 } } },
          {
            type: 'content_block_delta',
            index: 0,
            delta: { type: 'text_delta', text: 'Hello ' },
          },
          {
            type: 'content_block_delta',
            index: 0,
            delta: { type: 'text_delta', text: 'world' },
          },
          {
            type: 'message_delta',
            delta: { stop_reason: 'end_turn' },
            usage: { output_tokens: 2 },
          },
          { type: 'message_stop' },
        ]),
        META,
      ),
    )

    const text = chunks
      .map(
        (chunk) =>
          (chunk.choices as Array<{ delta: { content?: string } }>)[0]?.delta
            .content ?? '',
      )
      .join('')

    expect(text).toBe('Hello world')
  })
})
