import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
}))

vi.mock('undici', () => ({
  fetch: mocks.fetch,
  ProxyAgent: class ProxyAgent {},
}))

import { createAnthropicChatCompletion } from '#/lib/ai/providers/anthropic.server'

const encoder = new TextEncoder()

beforeEach(() => {
  mocks.fetch.mockReset()
})

describe('Anthropic streaming tool call normalization', () => {
  it('emits a pure tool call with arguments assembled across fragments', async () => {
    const frames = await streamAnthropicEvents([
      messageStart(12),
      toolStart(0, 'toolu_weather', 'get_weather'),
      toolArguments(0, '{"city":"'),
      toolArguments(0, 'Paris","unit":"c"}'),
      { index: 0, type: 'content_block_stop' },
      messageDelta('tool_use', 8),
      { type: 'message_stop' },
    ])

    const chunks = jsonChunks(frames)
    const toolDeltas = chunks.flatMap(readToolCalls)

    expect(textDeltas(chunks)).toEqual([])
    expect(toolDeltas).toEqual([
      {
        function: { arguments: '', name: 'get_weather' },
        id: 'toolu_weather',
        index: 0,
        type: 'function',
      },
      {
        function: { arguments: '{"city":"' },
        index: 0,
      },
      {
        function: { arguments: 'Paris","unit":"c"}' },
        index: 0,
      },
    ])
    expect(reassembleArguments(toolDeltas, 0)).toBe(
      '{"city":"Paris","unit":"c"}',
    )
    expectTerminalSequence(frames, {
      completion_tokens: 8,
      prompt_tokens: 12,
      total_tokens: 20,
    })
  })

  it('preserves leading text alongside a streamed tool call', async () => {
    const frames = await streamAnthropicEvents([
      messageStart(10),
      {
        content_block: { text: '', type: 'text' },
        index: 0,
        type: 'content_block_start',
      },
      {
        delta: { text: 'Let me check that. ', type: 'text_delta' },
        index: 0,
        type: 'content_block_delta',
      },
      { index: 0, type: 'content_block_stop' },
      toolStart(1, 'toolu_time', 'get_time'),
      toolArguments(1, '{"timezone":"UTC"}'),
      { index: 1, type: 'content_block_stop' },
      messageDelta('tool_use', 6),
      { type: 'message_stop' },
    ])

    const chunks = jsonChunks(frames)
    const toolDeltas = chunks.flatMap(readToolCalls)

    expect(textDeltas(chunks)).toEqual(['Let me check that. '])
    expect(toolDeltas).toEqual([
      {
        function: { arguments: '', name: 'get_time' },
        id: 'toolu_time',
        index: 0,
        type: 'function',
      },
      {
        function: { arguments: '{"timezone":"UTC"}' },
        index: 0,
      },
    ])
    expectTerminalSequence(frames, {
      completion_tokens: 6,
      prompt_tokens: 10,
      total_tokens: 16,
    })
  })

  it('keeps two tool indexes distinct and terminates with usage before one DONE', async () => {
    const frames = await streamAnthropicEvents([
      messageStart(21),
      toolStart(0, 'toolu_weather', 'get_weather'),
      toolArguments(0, '{"city":'),
      toolStart(1, 'toolu_time', 'get_time'),
      toolArguments(1, '{"timezone":'),
      toolArguments(0, '"Paris"}'),
      toolArguments(1, '"UTC"}'),
      { index: 0, type: 'content_block_stop' },
      { index: 1, type: 'content_block_stop' },
      messageDelta('tool_use', 13),
      { type: 'message_stop' },
    ])

    const chunks = jsonChunks(frames)
    const toolDeltas = chunks.flatMap(readToolCalls)
    expect(
      toolDeltas
        .filter((toolCall) => typeof toolCall.id === 'string')
        .map((toolCall) => ({
          id: toolCall.id,
          index: toolCall.index,
          name: toolCall.function?.name,
        })),
    ).toEqual([
      { id: 'toolu_weather', index: 0, name: 'get_weather' },
      { id: 'toolu_time', index: 1, name: 'get_time' },
    ])
    expect(reassembleArguments(toolDeltas, 0)).toBe('{"city":"Paris"}')
    expect(reassembleArguments(toolDeltas, 1)).toBe('{"timezone":"UTC"}')
    expectTerminalSequence(frames, {
      completion_tokens: 13,
      prompt_tokens: 21,
      total_tokens: 34,
    })
  })
})

async function streamAnthropicEvents(
  events: Array<Record<string, unknown>>,
): Promise<string[]> {
  mocks.fetch.mockResolvedValue(anthropicStreamResponse(events))

  const response = await createAnthropicChatCompletion(
    {
      max_tokens: 64,
      messages: [{ content: 'Use the available tools.', role: 'user' }],
      model: 'claude-sonnet',
      stream: true,
      stream_options: { include_usage: true },
      tools: [
        {
          function: {
            description: 'Get weather',
            name: 'get_weather',
            parameters: { type: 'object' },
          },
          type: 'function',
        },
        {
          function: {
            description: 'Get time',
            name: 'get_time',
            parameters: { type: 'object' },
          },
          type: 'function',
        },
      ],
    },
    'anthropic/claude-sonnet',
    { apiKeyOverride: 'fixture-key' },
  )

  expect(response.status).toBe(200)
  return (await response.text())
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => line.slice('data: '.length))
}

function anthropicStreamResponse(events: Array<Record<string, unknown>>) {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            events
              .map(
                (event) =>
                  `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`,
              )
              .join(''),
          ),
        )
        controller.close()
      },
    }),
    {
      headers: { 'content-type': 'text/event-stream' },
      status: 200,
    },
  )
}

function messageStart(inputTokens: number) {
  return {
    message: { usage: { input_tokens: inputTokens } },
    type: 'message_start',
  }
}

function messageDelta(stopReason: string, outputTokens: number) {
  return {
    delta: { stop_reason: stopReason },
    type: 'message_delta',
    usage: { output_tokens: outputTokens },
  }
}

function toolStart(index: number, id: string, name: string) {
  return {
    content_block: { id, input: {}, name, type: 'tool_use' },
    index,
    type: 'content_block_start',
  }
}

function toolArguments(index: number, partialJson: string) {
  return {
    delta: { partial_json: partialJson, type: 'input_json_delta' },
    index,
    type: 'content_block_delta',
  }
}

type ToolCallDelta = {
  function?: { arguments?: string; name?: string }
  id?: string
  index?: number
  type?: string
}

function jsonChunks(frames: string[]) {
  return frames
    .filter((frame) => frame !== '[DONE]')
    .map((frame) => JSON.parse(frame) as Record<string, unknown>)
}

function readChoice(chunk: Record<string, unknown>) {
  return (
    chunk.choices as
      | Array<{
          delta?: { content?: string; tool_calls?: ToolCallDelta[] }
          finish_reason?: string | null
        }>
      | undefined
  )?.[0]
}

function readToolCalls(chunk: Record<string, unknown>) {
  return readChoice(chunk)?.delta?.tool_calls ?? []
}

function textDeltas(chunks: Array<Record<string, unknown>>) {
  return chunks
    .map((chunk) => readChoice(chunk)?.delta?.content)
    .filter((content): content is string => Boolean(content))
}

function reassembleArguments(toolDeltas: ToolCallDelta[], index: number) {
  return toolDeltas
    .filter((toolCall) => toolCall.index === index)
    .map((toolCall) => toolCall.function?.arguments ?? '')
    .join('')
}

function expectTerminalSequence(
  frames: string[],
  usage: {
    completion_tokens: number
    prompt_tokens: number
    total_tokens: number
  },
) {
  const chunks = jsonChunks(frames)
  const finishChunks = chunks.filter(
    (chunk) => readChoice(chunk)?.finish_reason === 'tool_calls',
  )
  const usageChunks = chunks.filter(
    (chunk) =>
      chunk.usage !== undefined &&
      typeof (chunk.usage as { completion_tokens?: unknown }).completion_tokens ===
        'number',
  )

  expect(finishChunks).toHaveLength(1)
  expect(finishChunks[0]?.usage).toBeUndefined()
  expect(usageChunks).toEqual([
    expect.objectContaining({
      choices: [],
      usage: expect.objectContaining(usage),
    }),
  ])
  expect(frames.filter((frame) => frame === '[DONE]')).toHaveLength(1)
  expect(frames.at(-1)).toBe('[DONE]')
  expect(frames.at(-2)).toBe(JSON.stringify(usageChunks[0]))
}
