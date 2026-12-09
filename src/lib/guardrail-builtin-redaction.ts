const REDACTION_MARKER = '[REDACTED]'

export const GUARDRAIL_BUILTIN_REDACTION_LIMITS = Object.freeze({
  maxConfigurationLength: 32_768,
  maxInputLength: 65_536,
  maxLabelLength: 100,
  maxOutputLength: 65_536,
  maxReplacements: 1_000,
  maxRules: 50,
})

export type GuardrailBuiltinRedactionResult = Readonly<{
  changed: boolean
  redactionCount: number
  text: string
  configurationRejected: boolean
}>

type StoredBuiltinRule = Readonly<{
  action: string
  label: string
  slug: string
}>

type SupportedSlug = 'credit-card' | 'email' | 'ip-address' | 'phone' | 'ssn'

type RedactionSpan = Readonly<{
  end: number
  replacement: string
  ruleIndex: number
  start: number
}>

const RULE_KEYS = new Set(['action', 'label', 'slug'])
const SUPPORTED_SLUGS = new Set<SupportedSlug>([
  'credit-card',
  'email',
  'ip-address',
  'phone',
  'ssn',
])
const LABEL_CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/

/**
 * Applies only deterministic, span-safe built-in PII redaction rules. The
 * result intentionally contains aggregate counts rather than match details.
 */
export function applyGuardrailBuiltinRedaction(input: {
  contentFilterBuiltins: string | null
  inputText: string
}): GuardrailBuiltinRedactionResult {
  if (
    typeof input.inputText !== 'string'
    || input.inputText.length > GUARDRAIL_BUILTIN_REDACTION_LIMITS.maxInputLength
  ) return rejectedResult(false)

  if (input.contentFilterBuiltins === null || input.contentFilterBuiltins === '') {
    return unchangedResult(input.inputText)
  }
  if (
    typeof input.contentFilterBuiltins !== 'string'
    || input.contentFilterBuiltins.length
      > GUARDRAIL_BUILTIN_REDACTION_LIMITS.maxConfigurationLength
  ) return rejectedResult(true)

  const rules = parseRules(input.contentFilterBuiltins)
  if (!rules) return rejectedResult(true)

  const spans: RedactionSpan[] = []
  for (const [ruleIndex, rule] of rules.entries()) {
    if (rule.action !== 'redact' || !isSupportedSlug(rule.slug)) continue
    const replacement = validReplacement(rule.label)
    for (const span of findSpans(rule.slug, input.inputText)) {
      spans.push({ ...span, replacement, ruleIndex })
      if (spans.length > GUARDRAIL_BUILTIN_REDACTION_LIMITS.maxReplacements) {
        return rejectedResult(false)
      }
    }
  }

  if (spans.length === 0) return unchangedResult(input.inputText)

  spans.sort((left, right) => (
    left.start - right.start
    || left.ruleIndex - right.ruleIndex
    || right.end - left.end
  ))

  const selected: RedactionSpan[] = []
  let copiedThrough = 0
  for (const span of spans) {
    if (span.start < copiedThrough) continue
    selected.push(span)
    copiedThrough = span.end
  }
  if (selected.length > GUARDRAIL_BUILTIN_REDACTION_LIMITS.maxReplacements) {
    return rejectedResult(false)
  }

  const chunks: string[] = []
  let outputLength = 0
  copiedThrough = 0
  for (const span of selected) {
    const prefix = input.inputText.slice(copiedThrough, span.start)
    outputLength += prefix.length + span.replacement.length
    if (outputLength > GUARDRAIL_BUILTIN_REDACTION_LIMITS.maxOutputLength) {
      return rejectedResult(false)
    }
    chunks.push(prefix, span.replacement)
    copiedThrough = span.end
  }

  const suffix = input.inputText.slice(copiedThrough)
  if (
    outputLength + suffix.length
    > GUARDRAIL_BUILTIN_REDACTION_LIMITS.maxOutputLength
  ) return rejectedResult(false)
  chunks.push(suffix)

  return Object.freeze({
    changed: true,
    configurationRejected: false,
    redactionCount: selected.length,
    text: chunks.join(''),
  })
}

function parseRules(value: string): StoredBuiltinRule[] | null {
  try {
    const parsed: unknown = JSON.parse(value)
    if (
      !Array.isArray(parsed)
      || parsed.length > GUARDRAIL_BUILTIN_REDACTION_LIMITS.maxRules
    ) return null

    const rules: StoredBuiltinRule[] = []
    for (const entry of parsed) {
      if (!isRecord(entry)) return null
      const keys = Reflect.ownKeys(entry)
      if (
        keys.length !== RULE_KEYS.size
        || keys.some((key) => typeof key !== 'string' || !RULE_KEYS.has(key))
      ) return null
      if (
        typeof entry.action !== 'string'
        || entry.action.length === 0
        || entry.action.length > 16
        || typeof entry.label !== 'string'
        || typeof entry.slug !== 'string'
        || entry.slug.length === 0
        || entry.slug.length > 64
      ) return null
      rules.push({
        action: entry.action,
        label: entry.label,
        slug: entry.slug,
      })
    }
    return rules
  } catch {
    return null
  }
}

function findSpans(slug: SupportedSlug, text: string) {
  if (slug === 'email') return findEmailSpans(text)
  if (slug === 'ssn') return findSsnSpans(text)
  if (slug === 'credit-card') return findCreditCardSpans(text)
  if (slug === 'ip-address') return findIpv4Spans(text)
  return findPhoneSpans(text)
}

function findEmailSpans(text: string) {
  return collectRegexSpans(
    text,
    /[a-z\d._%+-]+@[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?)+/gi,
    (value, start, source) => (
      !/[\w.+-]/.test(source[start - 1] ?? '')
      && !/[\w.-]/.test(source[start + value.length] ?? '')
    ),
  )
}

function findSsnSpans(text: string) {
  return collectRegexSpans(
    text,
    /(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}/g,
    (value, start, source) => (
      !/\d/.test(source[start - 1] ?? '')
      && !/\d/.test(source[start + value.length] ?? '')
    ),
  )
}

function findCreditCardSpans(text: string) {
  return collectRegexSpans(
    text,
    /\d(?:[ -]?\d){12,18}/g,
    (value, start, source) => {
      const next = source.slice(start + value.length, start + value.length + 2)
      if (/\d/.test(source[start - 1] ?? '') || /^[ -]?\d/.test(next)) return false
      return passesLuhn(value.replaceAll(/[ -]/g, ''))
    },
  )
}

function findIpv4Spans(text: string) {
  return collectRegexSpans(
    text,
    /\d{1,3}(?:\.\d{1,3}){3}/g,
    (value, start, source) => (
      !/[\d.]/.test(source[start - 1] ?? '')
      && !/[\d.]/.test(source[start + value.length] ?? '')
      && isValidIpv4(value)
    ),
  )
}

function findPhoneSpans(text: string) {
  return collectRegexSpans(
    text,
    /\+?(?:\(\d{1,4}\)|\d{1,4})(?:[ .-]?(?:\(\d{1,4}\)|\d{1,4})){2,5}/g,
    (value, start, source) => {
      if (
        /[\d+]/.test(source[start - 1] ?? '')
        || /\d/.test(source[start + value.length] ?? '')
      ) return false
      const digits = value.replaceAll(/\D/g, '')
      if (digits.length < 10 || digits.length > 15) return false
      return digits.length <= 12 || value.startsWith('+') || /[ ().-]/.test(value)
    },
  )
}

function collectRegexSpans(
  text: string,
  regex: RegExp,
  accepts: (value: string, start: number, source: string) => boolean,
) {
  const spans: Array<Readonly<{ end: number; start: number }>> = []
  for (const match of text.matchAll(regex)) {
    const value = match[0]
    const start = match.index
    if (value.length > 0 && accepts(value, start, text)) {
      spans.push(Object.freeze({ end: start + value.length, start }))
    }
  }
  return spans
}

function validReplacement(label: string) {
  return label.length > 0
    && label.length <= GUARDRAIL_BUILTIN_REDACTION_LIMITS.maxLabelLength
    && !LABEL_CONTROL_CHARACTERS.test(label)
    ? label
    : REDACTION_MARKER
}

function isValidIpv4(value: string) {
  return value.split('.').every((octet) => (
    /^\d{1,3}$/.test(octet)
    && (octet.length === 1 || !octet.startsWith('0'))
    && Number(octet) <= 255
  ))
}

function passesLuhn(digits: string) {
  if (!/^\d{13,19}$/.test(digits) || /^(\d)\1+$/.test(digits)) return false
  let sum = 0
  let double = false
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index])
    if (double) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
    double = !double
  }
  return sum % 10 === 0
}

function isSupportedSlug(value: string): value is SupportedSlug {
  return SUPPORTED_SLUGS.has(value as SupportedSlug)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function unchangedResult(text: string): GuardrailBuiltinRedactionResult {
  return Object.freeze({
    changed: false,
    configurationRejected: false,
    redactionCount: 0,
    text,
  })
}

function rejectedResult(
  configurationRejected: boolean,
): GuardrailBuiltinRedactionResult {
  return Object.freeze({
    changed: true,
    configurationRejected,
    redactionCount: 0,
    text: REDACTION_MARKER,
  })
}
