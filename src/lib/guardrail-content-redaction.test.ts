import { describe, expect, it } from 'vitest'

import {
  GUARDRAIL_REDACTION_LIMITS,
  GUARDRAIL_REDACTION_MARKER,
  applyGuardrailContentRedaction,
} from './guardrail-content-redaction'

function rules(entries: unknown[]) {
  return JSON.stringify(entries)
}

describe('applyGuardrailContentRedaction', () => {
  it('replaces every match deterministically and uses a valid label literally', () => {
    const inputText = 'token-12 TOKEN-34 token-56'
    const result = applyGuardrailContentRedaction({
      contentFilters: rules([
        { action: 'redact', label: '$&-hidden', pattern: 'token-[0-9]+' },
        { action: 'redact', label: '[UPPER]', pattern: 'TOKEN-[0-9]+' },
      ]),
      inputText,
    })

    expect(result).toEqual({
      metadata: {
        configurationRejected: false,
        inputRejected: false,
        outputRejected: false,
        replacementCount: 3,
        rulesApplied: 2,
        rulesSkipped: 0,
      },
      text: '$&-hidden [UPPER] $&-hidden',
    })
    expect(inputText).toBe('token-12 TOKEN-34 token-56')
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.metadata)).toBe(true)
  })

  it('uses the neutral marker for missing, empty, oversized, or control-character labels', () => {
    const result = applyGuardrailContentRedaction({
      contentFilters: rules([
        { action: 'redact', label: null, pattern: 'one' },
        { action: 'redact', label: '', pattern: 'two' },
        { action: 'redact', label: 'x'.repeat(101), pattern: 'three' },
        { action: 'redact', label: '[BAD]\n', pattern: 'four' },
      ]),
      inputText: 'one two three four',
    })

    expect(result.text).toBe(
      [GUARDRAIL_REDACTION_MARKER, GUARDRAIL_REDACTION_MARKER,
        GUARDRAIL_REDACTION_MARKER, GUARDRAIL_REDACTION_MARKER].join(' '),
    )
    expect(result.metadata.replacementCount).toBe(4)
  })

  it('handles unicode and repeated matches without splitting surrogate pairs', () => {
    const result = applyGuardrailContentRedaction({
      contentFilters: rules([
        { action: 'redact', label: '[秘密]', pattern: '秘密|😀' },
      ]),
      inputText: '秘密😀秘密😀',
    })

    expect(result.text).toBe('[秘密][秘密][秘密][秘密]')
    expect(result.metadata.replacementCount).toBe(4)
  })

  it('skips malformed entries, non-redact actions, invalid regexes, and non-strict shapes', () => {
    const result = applyGuardrailContentRedaction({
      contentFilters: rules([
        { action: 'redact', label: '[BROKEN]', pattern: '[' },
        { action: 'block', label: '[BLOCK]', pattern: 'secret' },
        { action: 'redact', label: '[EXTRA]', pattern: 'secret', extra: true },
        { action: 'redact', pattern: 'secret' },
        null,
        { action: 'redact', label: '[OK]', pattern: 'secret' },
      ]),
      inputText: 'secret',
    })

    expect(result.text).toBe('[OK]')
    expect(result.metadata).toMatchObject({
      configurationRejected: false,
      replacementCount: 1,
      rulesApplied: 1,
      rulesSkipped: 5,
    })
    expect(JSON.stringify(result)).not.toContain('Invalid regular expression')
    expect(JSON.stringify(result)).not.toContain('secret')
  })

  it('ignores zero-width matches without looping and still replaces non-empty matches', () => {
    const result = applyGuardrailContentRedaction({
      contentFilters: rules([
        { action: 'redact', label: '[X]', pattern: 'a*' },
        { action: 'redact', label: '[ZERO]', pattern: '(?=b)' },
      ]),
      inputText: 'aa😀b',
    })

    expect(result.text).toBe('[X]😀b')
    expect(result.metadata.replacementCount).toBe(1)
  })

  it('fails closed for malformed stored JSON and oversized rule arrays', () => {
    const malformed = applyGuardrailContentRedaction({
      contentFilters: '{not-json',
      inputText: 'private-value',
    })
    const oversized = applyGuardrailContentRedaction({
      contentFilters: rules(Array.from(
        { length: GUARDRAIL_REDACTION_LIMITS.maxRules + 1 },
        () => ({ action: 'redact', label: '[X]', pattern: 'x' }),
      )),
      inputText: 'private-value',
    })

    for (const result of [malformed, oversized]) {
      expect(result.text).toBe(GUARDRAIL_REDACTION_MARKER)
      expect(result.metadata.configurationRejected).toBe(true)
      expect(JSON.stringify(result)).not.toContain('private-value')
    }
  })

  it('fails closed without throwing for proxy and accessor inputs', () => {
    const proxy = new Proxy({}, {
      get() {
        throw new Error('sensitive proxy detail')
      },
    })
    const accessor = {
      get inputText() {
        throw new Error('sensitive accessor detail')
      },
      contentFilters: null,
    }

    for (const input of [proxy, accessor]) {
      const result = applyGuardrailContentRedaction(input)
      expect(result.text).toBe(GUARDRAIL_REDACTION_MARKER)
      expect(result.metadata.inputRejected).toBe(true)
      expect(JSON.stringify(result)).not.toMatch(/sensitive|proxy detail|accessor detail/i)
    }
  })

  it('bounds input and output without returning rejected plaintext', () => {
    const oversizedInput = 's'.repeat(
      GUARDRAIL_REDACTION_LIMITS.maxInputLength + 1,
    )
    const rejectedInput = applyGuardrailContentRedaction({
      contentFilters: null,
      inputText: oversizedInput,
    })
    const rejectedOutput = applyGuardrailContentRedaction({
      contentFilters: rules([
        { action: 'redact', label: 'x'.repeat(100), pattern: 'a' },
      ]),
      inputText: 'a'.repeat(
        Math.floor(GUARDRAIL_REDACTION_LIMITS.maxOutputLength / 2),
      ),
    })

    expect(rejectedInput.text).toBe(GUARDRAIL_REDACTION_MARKER)
    expect(rejectedInput.metadata.inputRejected).toBe(true)
    expect(rejectedOutput.text).toBe(GUARDRAIL_REDACTION_MARKER)
    expect(rejectedOutput.metadata.outputRejected).toBe(true)
    expect(rejectedOutput.text.length).toBeLessThanOrEqual(
      GUARDRAIL_REDACTION_LIMITS.maxOutputLength,
    )
  })

  it('bounds total replacements and never returns a partially redacted value', () => {
    const inputText = 'a'.repeat(
      GUARDRAIL_REDACTION_LIMITS.maxReplacements + 1,
    )
    const result = applyGuardrailContentRedaction({
      contentFilters: rules([
        { action: 'redact', label: '[X]', pattern: 'a' },
      ]),
      inputText,
    })

    expect(result.text).toBe(GUARDRAIL_REDACTION_MARKER)
    expect(result.metadata.outputRejected).toBe(true)
    expect(JSON.stringify(result)).not.toContain(inputText)
  })
})
