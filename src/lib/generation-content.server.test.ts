import { describe, expect, it } from 'vitest'

import {
  buildGenerationContentSnapshot,
  prepareGenerationContentForStorage,
} from '#/lib/generation-content.server'

describe('generation content snapshots', () => {
  it('extracts OpenRouter-style input and output from a chat completion', () => {
    const snapshot = buildGenerationContentSnapshot({
      requestBody: {
        messages: [{ content: 'What is the meaning of life?', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
      },
      responseBody: {
        choices: [
          {
            message: {
              content: 'A durable question with many answers.',
              reasoning: null,
              role: 'assistant',
            },
          },
        ],
      },
    })

    expect(snapshot).toEqual({
      input: {
        messages: [{ content: 'What is the meaning of life?', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
      },
      output: {
        completion: 'A durable question with many answers.',
        reasoning: null,
      },
    })
  })

  it('serializes detached bounded snapshots for storage', () => {
    const input = { messages: [{ content: 'private', role: 'user' }] }
    const prepared = prepareGenerationContentForStorage({
      input,
      output: { completion: 'answer' },
    })

    expect(prepared).toEqual({
      inputJson: '{"messages":[{"content":"private","role":"user"}]}',
      ok: true,
      outputJson: '{"completion":"answer"}',
    })
    input.messages[0]!.content = 'changed'
    expect(prepared.ok && prepared.inputJson).not.toContain('changed')
  })

  it('rejects unsafe content without invoking accessors', () => {
    let reads = 0
    const input = {}
    Object.defineProperty(input, 'secret', {
      enumerable: true,
      get() {
        reads += 1
        return 'do not retain'
      },
    })

    expect(prepareGenerationContentForStorage({ input, output: null })).toEqual({
      ok: false,
    })
    expect(reads).toBe(0)
  })
})
