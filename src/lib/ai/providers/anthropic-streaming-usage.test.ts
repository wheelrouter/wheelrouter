import { describe, expect, it } from 'vitest'

import {
  createAnthropicStreamingState,
  transformAnthropicStreamingEvent,
} from '#/lib/ai/providers/anthropic.server'

const context = {
  created: 1_725_000_000,
  id: 'chatcmpl_gateway',
  model: 'anthropic/claude-sonnet-4',
}

describe('Anthropic streaming usage normalization', () => {
  it('carries message_start input usage into the final OpenAI usage chunk', () => {
    const state = createAnthropicStreamingState()

    expect(
      transformAnthropicStreamingEvent(
        {
          message: {
            usage: {
              cache_creation_input_tokens: 3,
              cache_read_input_tokens: 5,
              input_tokens: 25,
              output_tokens: 1,
            },
          },
          type: 'message_start',
        },
        { ...context, state },
      ),
    ).toMatchObject({
      choices: [],
      usage: {
        prompt_tokens: 25,
        prompt_tokens_details: {
          cache_write_tokens: 3,
          cached_tokens: 5,
        },
      },
    })

    const firstDelta = transformAnthropicStreamingEvent(
      {
        delta: { stop_reason: 'end_turn' },
        type: 'message_delta',
        usage: { output_tokens: 15 },
      },
      { ...context, state },
    )
    expect(firstDelta).toMatchObject({
      choices: [{ finish_reason: 'stop' }],
    })
    expect(firstDelta).not.toHaveProperty('usage')

    const secondDelta = transformAnthropicStreamingEvent(
      {
        delta: { stop_reason: 'end_turn' },
        type: 'message_delta',
        usage: {
          cache_read_input_tokens: 6,
          input_tokens: 30,
          output_tokens: 20,
        },
      },
      { ...context, state },
    )
    expect(secondDelta).toMatchObject({
      choices: [{ finish_reason: 'stop' }],
    })
    expect(secondDelta).not.toHaveProperty('usage')

    expect(
      transformAnthropicStreamingEvent(
        { type: 'message_stop' },
        { ...context, state },
      ),
    ).toMatchObject({
      choices: [],
      usage: {
        completion_tokens: 20,
        prompt_tokens: 39,
        prompt_tokens_details: {
          cache_write_tokens: 3,
          cached_tokens: 6,
        },
        total_tokens: 59,
      },
    })
  })

  it('keeps text deltas independent from accumulated usage state', () => {
    const state = createAnthropicStreamingState()
    state.inputTokens = 12

    expect(
      transformAnthropicStreamingEvent(
        {
          delta: { text: 'hello', type: 'text_delta' },
          type: 'content_block_delta',
        },
        { ...context, state },
      ),
    ).toMatchObject({
      choices: [{ delta: { content: 'hello' }, finish_reason: null }],
    })
  })

  it('does not invent zero usage when input or output usage is absent', () => {
    const missingInput = createAnthropicStreamingState()
    const withoutInput = transformAnthropicStreamingEvent(
      {
        delta: { stop_reason: 'end_turn' },
        type: 'message_delta',
        usage: { output_tokens: 4 },
      },
      { ...context, state: missingInput },
    ) as Record<string, unknown>
    expect(withoutInput.usage).toBeUndefined()

    const missingOutput = createAnthropicStreamingState()
    expect(transformAnthropicStreamingEvent(
      {
        message: { usage: { input_tokens: 9 } },
        type: 'message_start',
      },
      { ...context, state: missingOutput },
    )).toMatchObject({ usage: { prompt_tokens: 9 } })
    const withoutOutput = transformAnthropicStreamingEvent(
      { delta: { stop_reason: 'end_turn' }, type: 'message_delta', usage: {} },
      { ...context, state: missingOutput },
    ) as Record<string, unknown>
    expect(withoutOutput.usage).toBeUndefined()
  })

  it('normalizes mid-stream errors and only marks message_stop as success', () => {
    const failed = createAnthropicStreamingState()
    expect(
      transformAnthropicStreamingEvent(
        {
          error: { message: 'Overloaded', type: 'overloaded_error' },
          type: 'error',
        },
        { ...context, state: failed },
      ),
    ).toMatchObject({
      choices: [{ delta: { content: '' }, finish_reason: 'error' }],
      error: {
        code: 503,
        message: 'Provider is temporarily overloaded.',
        metadata: { error_type: 'provider_overloaded' },
      },
      provider: 'anthropic',
    })
    expect(failed).toMatchObject({
      errorMessage: 'Overloaded',
      terminal: 'errored',
    })
    expect(
      transformAnthropicStreamingEvent(
        { type: 'message_stop' },
        { ...context, state: failed },
      ),
    ).toBeNull()
    expect(failed.terminal).toBe('errored')

    const completed = createAnthropicStreamingState()
    expect(
      transformAnthropicStreamingEvent(
        { type: 'message_stop' },
        { ...context, state: completed },
      ),
    ).toBeNull()
    expect(completed.terminal).toBe('completed')
    expect(createAnthropicStreamingState().terminal).toBe('open')
  })
})
