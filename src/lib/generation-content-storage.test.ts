import { describe, expect, it, vi } from 'vitest'

import {
  GENERATION_CONTENT_STORAGE_LIMITS,
  parseStoredGenerationContent,
  type GenerationContentJsonValue,
} from './generation-content-storage'

const fallback = Object.freeze({ unavailable: true })

describe('parseStoredGenerationContent', () => {
  it('returns valid JSON-compatible generation content', () => {
    const stored = JSON.stringify({
      input: {
        messages: [{ content: 'Hello', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
      },
      output: { completion: 'Hi!', reasoning: null },
      sampled: true,
      tokens: 2,
    })

    expect(parseStoredGenerationContent(stored, fallback)).toEqual({
      input: {
        messages: [{ content: 'Hello', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
      },
      output: { completion: 'Hi!', reasoning: null },
      sampled: true,
      tokens: 2,
    })
  })

  it.each(['', '{', '{"input":undefined}', 'not-json'])(
    'returns the fallback for malformed JSON: %j',
    stored => {
      expect(parseStoredGenerationContent(stored, fallback)).toBe(fallback)
    },
  )

  it('rejects oversized storage text before parsing it', () => {
    const parse = vi.spyOn(JSON, 'parse')
    const oversized = 'x'.repeat(
      GENERATION_CONTENT_STORAGE_LIMITS.maxJsonLength + 1,
    )

    expect(parseStoredGenerationContent(oversized, fallback)).toBe(fallback)
    expect(parse).not.toHaveBeenCalled()
    parse.mockRestore()
  })

  it('rejects content deeper than the depth limit', () => {
    const stored = `${'['.repeat(
      GENERATION_CONTENT_STORAGE_LIMITS.maxDepth + 1,
    )}null${']'.repeat(GENERATION_CONTENT_STORAGE_LIMITS.maxDepth + 1)}`

    expect(parseStoredGenerationContent(stored, fallback)).toBe(fallback)
  })

  it.each([
    [
      'string',
      JSON.stringify(
        'x'.repeat(GENERATION_CONTENT_STORAGE_LIMITS.maxStringLength + 1),
      ),
    ],
    [
      'array',
      JSON.stringify(
        Array.from(
          { length: GENERATION_CONTENT_STORAGE_LIMITS.maxArrayLength + 1 },
          () => null,
        ),
      ),
    ],
    [
      'object',
      JSON.stringify(
        Object.fromEntries(
          Array.from(
            {
              length:
                GENERATION_CONTENT_STORAGE_LIMITS.maxObjectProperties + 1,
            },
            (_, index) => [`key_${index}`, null],
          ),
        ),
      ),
    ],
    [
      'node count',
      JSON.stringify(
        Array.from(
          {
            length:
              Math.floor(
                GENERATION_CONTENT_STORAGE_LIMITS.maxNodes /
                  GENERATION_CONTENT_STORAGE_LIMITS.maxArrayLength,
              ) + 1,
          },
          () =>
            Array.from(
              { length: GENERATION_CONTENT_STORAGE_LIMITS.maxArrayLength },
              () => null,
            ),
        ),
      ),
    ],
  ])('rejects content over the %s limit', (_limit, stored) => {
    expect(parseStoredGenerationContent(stored, fallback)).toBe(fallback)
  })

  it.each([undefined, null, 42, {}, Symbol('stored')])(
    'returns the fallback for incompatible stored input without throwing',
    stored => {
      expect(parseStoredGenerationContent(stored, fallback)).toBe(fallback)
    },
  )

  it('returns the fallback if parsing unexpectedly throws a non-Error value', () => {
    const parse = vi.spyOn(JSON, 'parse').mockImplementation(() => {
      throw 'parse failure'
    })

    expect(parseStoredGenerationContent('{}', fallback)).toBe(fallback)
    parse.mockRestore()
  })

  it('has a JSON-compatible return type', () => {
    const result: GenerationContentJsonValue = parseStoredGenerationContent(
      'null',
      fallback,
    )

    expect(result).toBeNull()
  })
})
