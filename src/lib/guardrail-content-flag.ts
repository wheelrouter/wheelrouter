import { detectGuardrailPromptInjection } from './guardrail-prompt-injection-detector'

export const GUARDRAIL_CONTENT_FLAG_LIMITS = Object.freeze({
  maxInputLength: 65_536,
  maxLabelLength: 100,
  maxRules: 50,
})

export type GuardrailContentFlagResult = Readonly<{
  flagCount: number
  flagged: boolean
}>

type StoredBuiltinRule = Readonly<{
  action: string
  label: string
  slug: string
}>

const RULE_KEYS = new Set(['action', 'label', 'slug'])
const NO_FLAGS = Object.freeze({ flagCount: 0, flagged: false })

/**
 * Counts configured high-confidence prompt-injection flags without returning
 * rule details, matched content, or parser errors.
 */
export function evaluateGuardrailBuiltinFlags(input: {
  allowlist?: ReadonlyArray<string>
  contentFilterBuiltins: string | null
  inputText: string
}): GuardrailContentFlagResult {
  if (
    typeof input.inputText !== 'string'
    || input.inputText.length === 0
    || input.inputText.length > GUARDRAIL_CONTENT_FLAG_LIMITS.maxInputLength
  ) return NO_FLAGS

  const rules = parseRules(input.contentFilterBuiltins)
  if (!rules || isExactAllowlisted(input.inputText, input.allowlist)) {
    return NO_FLAGS
  }
  if (!detectGuardrailPromptInjection(input.inputText)) return NO_FLAGS

  const matchingRuleCount = rules.reduce(
    (count, rule) => count + (
      rule.action === 'flag'
      && rule.slug === 'regex-prompt-injection'
        ? 1
        : 0
    ),
    0,
  )

  return matchingRuleCount === 0
    ? NO_FLAGS
    : Object.freeze({ flagCount: matchingRuleCount, flagged: true })
}

function parseRules(value: string | null): StoredBuiltinRule[] | null {
  if (!value) return null

  try {
    const parsed: unknown = JSON.parse(value)
    if (
      !Array.isArray(parsed)
      || parsed.length > GUARDRAIL_CONTENT_FLAG_LIMITS.maxRules
    ) return null

    const rules: StoredBuiltinRule[] = []
    for (const entry of parsed) {
      if (!isRecord(entry)) return null

      const keys = Reflect.ownKeys(entry)
      if (
        keys.length !== RULE_KEYS.size
        || keys.some((key) => typeof key !== 'string' || !RULE_KEYS.has(key))
      ) return null

      const action = entry.action
      const label = entry.label
      const slug = entry.slug
      if (
        typeof action !== 'string'
        || typeof label !== 'string'
        || label.length > GUARDRAIL_CONTENT_FLAG_LIMITS.maxLabelLength
        || typeof slug !== 'string'
        || (action === 'flag' && slug !== 'regex-prompt-injection')
      ) return null

      rules.push({ action, label, slug })
    }
    return rules
  } catch {
    return null
  }
}

function isExactAllowlisted(
  text: string,
  allowlist?: ReadonlyArray<string>,
) {
  const normalized = text.trim().toLocaleLowerCase('en-US')
  return normalized.length > 0 && (allowlist ?? []).some(
    (entry) => typeof entry === 'string'
      && entry.trim().toLocaleLowerCase('en-US') === normalized,
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
