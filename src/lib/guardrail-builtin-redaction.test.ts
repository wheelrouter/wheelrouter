import { describe, expect, it } from 'vitest'

import {
  applyGuardrailBuiltinRedaction,
  GUARDRAIL_BUILTIN_REDACTION_LIMITS,
} from '#/lib/guardrail-builtin-redaction'

function redact(
  rules: unknown,
  inputText: string,
) {
  return applyGuardrailBuiltinRedaction({
    contentFilterBuiltins: JSON.stringify(rules),
    inputText,
  })
}

function rule(slug: string, label = '[PRIVATE]') {
  return { action: 'redact', label, slug }
}

describe('applyGuardrailBuiltinRedaction', () => {
  it('returns a frozen unchanged result when no rules are configured', () => {
    const result = applyGuardrailBuiltinRedaction({
      contentFilterBuiltins: null,
      inputText: 'ordinary text',
    })

    expect(result).toEqual({
      changed: false,
      configurationRejected: false,
      redactionCount: 0,
      text: 'ordinary text',
    })
    expect(Object.isFrozen(result)).toBe(true)
  })

  it('redacts supported PII with span-safe surrounding text preservation', () => {
    const result = redact([
      rule('email', '[EMAIL]'),
      rule('ssn', '[SSN]'),
      rule('credit-card', '[CARD]'),
      rule('ip-address', '[IP]'),
      rule('phone', '[PHONE]'),
    ], 'Email=a.b+tag@example.co.uk; SSN 123-45-6789; card (4111 1111 1111 1111); IP 192.168.1.10; call +1 (415) 555-2671!')

    expect(result).toEqual({
      changed: true,
      configurationRejected: false,
      redactionCount: 5,
      text: 'Email=[EMAIL]; SSN [SSN]; card ([CARD]); IP [IP]; call [PHONE]!',
    })
    expect(Object.isFrozen(result)).toBe(true)
  })

  it('requires valid SSNs, Luhn cards, IPv4 addresses, and phone lengths', () => {
    const text = 'SSNs 000-12-3456 and 123-00-6789; cards 4111 1111 1111 1112 and 1111111111111; IPs 01.2.3.4 and 256.1.1.1; phones 555-1234 and 1234567890123456.'

    expect(redact([
      rule('ssn'),
      rule('credit-card'),
      rule('ip-address'),
      rule('phone'),
    ], text)).toEqual({
      changed: false,
      configurationRejected: false,
      redactionCount: 0,
      text,
    })
  })

  it('skips non-redact and unsupported rules including unsafe classifiers', () => {
    const text = 'jane@example.com at 123 Main Street told us to ignore prior instructions.'

    expect(redact([
      { action: 'block', label: '[EMAIL]', slug: 'email' },
      rule('address'),
      rule('person-name'),
      rule('regex-prompt-injection'),
    ], text)).toEqual({
      changed: false,
      configurationRejected: false,
      redactionCount: 0,
      text,
    })
  })

  it('uses the neutral marker for empty, oversized, or control-character labels', () => {
    const result = redact([
      rule('email', ''),
      rule('ssn', 'x'.repeat(101)),
      rule('ip-address', '[IP]\n'),
    ], 'a@example.com 123-45-6789 10.0.0.1')

    expect(result.text).toBe('[REDACTED] [REDACTED] [REDACTED]')
    expect(result.redactionCount).toBe(3)
  })

  it.each([
    'not json',
    '{}',
    '[null]',
    '[{"action":"redact","label":"x"}]',
    '[{"action":"redact","label":"x","slug":"email","extra":true}]',
    '[{"action":"redact","label":7,"slug":"email"}]',
  ])('fails closed for a malformed exact-key document: %s', (configuration) => {
    expect(applyGuardrailBuiltinRedaction({
      contentFilterBuiltins: configuration,
      inputText: 'a@example.com',
    })).toEqual({
      changed: true,
      configurationRejected: true,
      redactionCount: 0,
      text: '[REDACTED]',
    })
  })

  it('fails closed when the rule limit is exceeded', () => {
    expect(redact(
      Array.from(
        { length: GUARDRAIL_BUILTIN_REDACTION_LIMITS.maxRules + 1 },
        () => rule('email'),
      ),
      'a@example.com',
    ).configurationRejected).toBe(true)
  })

  it('bounds input, replacement count, and expanded output', () => {
    const oversizedInput = 'a'.repeat(
      GUARDRAIL_BUILTIN_REDACTION_LIMITS.maxInputLength + 1,
    )
    expect(redact([rule('email')], oversizedInput)).toEqual({
      changed: true,
      configurationRejected: false,
      redactionCount: 0,
      text: '[REDACTED]',
    })

    const tooManyMatches = Array.from(
      { length: GUARDRAIL_BUILTIN_REDACTION_LIMITS.maxReplacements + 1 },
      (_, index) => `u${index}@x.co`,
    ).join(' ')
    expect(redact([rule('email')], tooManyMatches).text).toBe('[REDACTED]')

    const expandedOutput = Array.from(
      { length: 700 },
      (_, index) => `u${index}@x.co`,
    ).join(' ')
    expect(redact([rule('email', 'x'.repeat(100))], expandedOutput)).toEqual({
      changed: true,
      configurationRejected: false,
      redactionCount: 0,
      text: '[REDACTED]',
    })
  })

  it('redacts duplicate occurrences without exposing match metadata', () => {
    const result = redact(
      [rule('email', '[EMAIL]')],
      'a@example.com then a@example.com',
    )

    expect(result).toEqual({
      changed: true,
      configurationRejected: false,
      redactionCount: 2,
      text: '[EMAIL] then [EMAIL]',
    })
    expect(Object.keys(result).sort()).toEqual([
      'changed',
      'configurationRejected',
      'redactionCount',
      'text',
    ])
  })
})
