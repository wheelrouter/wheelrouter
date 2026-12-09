import { describe, expect, it } from 'vitest'

import {
  extractPresetSystemPromptForTest,
  extractSystemPromptForTest,
  normalizePresetStatusForTest,
  normalizePresetConfigForTest,
  previewSystemPromptForTest,
} from '#/lib/presets.server'

describe('OpenRouter preset creation helpers', () => {
  it('persists only preset-compatible chat config fields', () => {
    expect(
      normalizePresetConfigForTest({
        messages: [{ content: 'hello', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        prompt: 'legacy prompt ignored',
        stream: true,
        temperature: 0.7,
        tools: [{ function: { name: 'lookup' }, type: 'function' }],
      }),
    ).toEqual({
      value: {
        model: 'openai/gpt-4.1-mini',
        temperature: 0.7,
        tools: [{ function: { name: 'lookup' }, type: 'function' }],
      },
    })
  })

  it('extracts system prompt text without storing user messages', () => {
    expect(
      extractSystemPromptForTest([
        { content: 'Be concise.', role: 'system' },
        { content: 'private user text', role: 'user' },
        {
          content: [
            { text: 'Use JSON.', type: 'text' },
            { image_url: { url: 'https://example.test/a.png' }, type: 'image_url' },
          ],
          role: 'system',
        },
      ]),
    ).toEqual({ value: 'Be concise.\n\nUse JSON.' })
  })

  it('uses Responses instructions as the reusable preset system prompt', () => {
    expect(
      extractPresetSystemPromptForTest({
        input: 'private one-off input',
        instructions: 'Answer with terse JSON.',
        model: 'openai/gpt-4.1-mini',
      }),
    ).toEqual({ value: 'Answer with terse JSON.' })
  })

  it('normalizes supported preset lifecycle statuses', () => {
    expect(normalizePresetStatusForTest('active')).toEqual({ value: 'active' })
    expect(normalizePresetStatusForTest('disabled')).toEqual({ value: 'disabled' })
    expect(normalizePresetStatusForTest('inactive')).toEqual({ value: 'disabled' })
    expect(normalizePresetStatusForTest('archived')).toEqual({ value: 'archived' })
    expect(normalizePresetStatusForTest('deleted')).toEqual({
      error: 'Preset status must be active, disabled, or archived.',
    })
  })

  it('keeps dashboard system prompt previews compact', () => {
    expect(previewSystemPromptForTest('  Use\n short\t answers.  ')).toBe(
      'Use short answers.',
    )

    expect(previewSystemPromptForTest('x'.repeat(200))).toHaveLength(160)
  })
})
