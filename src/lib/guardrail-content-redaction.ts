export const GUARDRAIL_REDACTION_MARKER = '[REDACTED]'

export const GUARDRAIL_REDACTION_LIMITS = Object.freeze({
  maxInputLength: 65_536,
  maxOutputLength: 65_536,
  maxPatternLength: 512,
  maxReplacements: 1_000,
  maxRules: 50,
})

export type GuardrailContentRedactionMetadata = Readonly<{
  configurationRejected: boolean
  inputRejected: boolean
  outputRejected: boolean
  replacementCount: number
  rulesApplied: number
  rulesSkipped: number
}>

export type GuardrailContentRedactionResult = Readonly<{
  metadata: GuardrailContentRedactionMetadata
  text: string
}>

type StoredRedactionRule = Readonly<{
  action: 'redact'
  label: string | null
  pattern: string
}>

type RuleApplication = Readonly<{
  outputRejected: boolean
  replacementCount: number
  text: string
}>

const RULE_KEYS = new Set(['action', 'label', 'pattern'])
const LABEL_CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/

/**
 * Applies stored custom `redact` rules without exposing matches or regex
 * failures. Invalid entries are isolated; document, input, and output bound
 * failures collapse to one neutral marker rather than returning partial data.
 */
export function applyGuardrailContentRedaction(
  input: unknown,
): GuardrailContentRedactionResult {
  const snapshot = readInput(input)
  if (!snapshot) return rejectedInputResult()

  const { contentFilters, inputText } = snapshot
  if (
    typeof inputText !== 'string'
    || inputText.length > GUARDRAIL_REDACTION_LIMITS.maxInputLength
  ) {
    return rejectedInputResult()
  }
  if (contentFilters === null || contentFilters === '') {
    return createResult(inputText, emptyMetadata())
  }
  if (typeof contentFilters !== 'string') {
    return rejectedConfigurationResult()
  }

  const parsed = parseRulesDocument(contentFilters)
  if (!parsed) return rejectedConfigurationResult()

  let text = inputText
  let replacementCount = 0
  let rulesApplied = 0
  let rulesSkipped = 0

  for (const entry of parsed) {
    const rule = parseRule(entry)
    if (!rule) {
      rulesSkipped += 1
      continue
    }

    let regex: RegExp
    try {
      regex = new RegExp(rule.pattern, 'g')
    } catch {
      rulesSkipped += 1
      continue
    }

    const application = applyRule(
      text,
      regex,
      validReplacement(rule.label),
      replacementCount,
    )
    if (application.outputRejected) {
      return createResult(GUARDRAIL_REDACTION_MARKER, {
        configurationRejected: false,
        inputRejected: false,
        outputRejected: true,
        replacementCount: 0,
        rulesApplied,
        rulesSkipped,
      })
    }
    text = application.text
    replacementCount = application.replacementCount
    rulesApplied += 1
  }

  return createResult(text, {
    configurationRejected: false,
    inputRejected: false,
    outputRejected: false,
    replacementCount,
    rulesApplied,
    rulesSkipped,
  })
}

function readInput(input: unknown): {
  contentFilters: unknown
  inputText: unknown
} | null {
  try {
    if (typeof input !== 'object' || input === null) return null
    return {
      contentFilters: Reflect.get(input, 'contentFilters'),
      inputText: Reflect.get(input, 'inputText'),
    }
  } catch {
    return null
  }
}

function parseRulesDocument(value: string): unknown[] | null {
  try {
    const parsed: unknown = JSON.parse(value)
    if (
      !Array.isArray(parsed)
      || parsed.length > GUARDRAIL_REDACTION_LIMITS.maxRules
    ) return null
    return parsed
  } catch {
    return null
  }
}

function parseRule(value: unknown): StoredRedactionRule | null {
  if (!isRecord(value)) return null

  try {
    const keys = Reflect.ownKeys(value)
    if (
      keys.length !== RULE_KEYS.size
      || keys.some((key) => typeof key !== 'string' || !RULE_KEYS.has(key))
    ) return null

    const descriptors = Object.getOwnPropertyDescriptors(value)
    if (Object.values(descriptors).some(
      (descriptor) => !('value' in descriptor),
    )) return null

    const action = descriptors.action?.value
    const label = descriptors.label?.value
    const pattern = descriptors.pattern?.value
    if (
      action !== 'redact'
      || (label !== null && typeof label !== 'string')
      || typeof pattern !== 'string'
      || pattern.length === 0
      || pattern.length > GUARDRAIL_REDACTION_LIMITS.maxPatternLength
    ) return null

    return { action, label, pattern }
  } catch {
    return null
  }
}

function applyRule(
  source: string,
  regex: RegExp,
  replacement: string,
  previousReplacementCount: number,
): RuleApplication {
  const chunks: string[] = []
  let outputLength = 0
  let copiedThrough = 0
  let replacementCount = previousReplacementCount

  try {
    for (;;) {
      const match = regex.exec(source)
      if (!match) break
      const matched = match[0] ?? ''
      if (matched.length === 0) {
        if (regex.lastIndex >= source.length) break
        regex.lastIndex = advanceCodePoint(source, regex.lastIndex)
        continue
      }

      replacementCount += 1
      if (replacementCount > GUARDRAIL_REDACTION_LIMITS.maxReplacements) {
        return rejectedRuleApplication()
      }

      const prefix = source.slice(copiedThrough, match.index)
      outputLength += prefix.length + replacement.length
      if (outputLength > GUARDRAIL_REDACTION_LIMITS.maxOutputLength) {
        return rejectedRuleApplication()
      }
      chunks.push(prefix, replacement)
      copiedThrough = match.index + matched.length
    }

    const suffix = source.slice(copiedThrough)
    if (
      outputLength + suffix.length
      > GUARDRAIL_REDACTION_LIMITS.maxOutputLength
    ) return rejectedRuleApplication()
    chunks.push(suffix)
    return Object.freeze({
      outputRejected: false,
      replacementCount,
      text: chunks.join(''),
    })
  } catch {
    return rejectedRuleApplication()
  }
}

function advanceCodePoint(value: string, index: number) {
  const codePoint = value.codePointAt(index)
  return index + (codePoint !== undefined && codePoint > 0xffff ? 2 : 1)
}

function validReplacement(label: string | null) {
  return label !== null
    && label.length > 0
    && label.length <= 100
    && !LABEL_CONTROL_CHARACTERS.test(label)
    ? label
    : GUARDRAIL_REDACTION_MARKER
}

function isRecord(value: unknown): value is Record<PropertyKey, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function rejectedRuleApplication(): RuleApplication {
  return Object.freeze({
    outputRejected: true,
    replacementCount: 0,
    text: GUARDRAIL_REDACTION_MARKER,
  })
}

function emptyMetadata(): GuardrailContentRedactionMetadata {
  return {
    configurationRejected: false,
    inputRejected: false,
    outputRejected: false,
    replacementCount: 0,
    rulesApplied: 0,
    rulesSkipped: 0,
  }
}

function rejectedInputResult() {
  return createResult(GUARDRAIL_REDACTION_MARKER, {
    ...emptyMetadata(),
    inputRejected: true,
  })
}

function rejectedConfigurationResult() {
  return createResult(GUARDRAIL_REDACTION_MARKER, {
    ...emptyMetadata(),
    configurationRejected: true,
  })
}

function createResult(
  text: string,
  metadata: GuardrailContentRedactionMetadata,
): GuardrailContentRedactionResult {
  return Object.freeze({
    metadata: Object.freeze({ ...metadata }),
    text,
  })
}
