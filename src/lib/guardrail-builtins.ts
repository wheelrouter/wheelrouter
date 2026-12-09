import { containsGuardrailAddress } from './guardrail-address-detector'
import { detectGuardrailPersonName } from './guardrail-person-name-detector'
import { detectGuardrailPromptInjection } from './guardrail-prompt-injection-detector'

export type GuardrailBuiltinBlockMatch = Readonly<{
  label: string
  slug:
    | 'address'
    | 'credit-card'
    | 'email'
    | 'ip-address'
    | 'person-name'
    | 'phone'
    | 'regex-prompt-injection'
    | 'ssn'
}>

type StoredBuiltinRule = Readonly<{
  action: string
  label: string
  slug: string
}>

const SUPPORTED_BLOCK_SLUGS = new Set<GuardrailBuiltinBlockMatch['slug']>([
  'address',
  'credit-card',
  'email',
  'ip-address',
  'person-name',
  'phone',
  'regex-prompt-injection',
  'ssn',
])

/**
 * Evaluates only deterministic built-in block rules. Redaction, flagging, and
 * classifier-like rules stay disabled until their mutation/audit semantics are
 * explicitly defined. No matched input is returned to the caller.
 */
export function evaluateGuardrailBuiltinBlocks(input: {
  allowlist?: ReadonlyArray<string>
  contentFilterBuiltins: string | null
  inputText: string
}): GuardrailBuiltinBlockMatch | null {
  const rules = parseRules(input.contentFilterBuiltins)
  if (!rules || input.inputText.length === 0) return null

  for (const rule of rules) {
    if (rule.action !== 'block' || !isSupportedBlockSlug(rule.slug)) continue
    if (
      rule.slug === 'regex-prompt-injection'
      && isExactAllowlisted(input.inputText, input.allowlist)
    ) continue
    if (matchesBuiltin(rule.slug, input.inputText)) {
      return Object.freeze({ label: rule.label, slug: rule.slug })
    }
  }
  return null
}

function parseRules(value: string | null): StoredBuiltinRule[] | null {
  if (!value) return null
  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed) || parsed.length > 50) return null
    const rules: StoredBuiltinRule[] = []
    for (const entry of parsed) {
      if (!isRecord(entry) || Reflect.ownKeys(entry).some(
        (key) => typeof key !== 'string' || !['action', 'label', 'slug'].includes(key),
      )) return null
      if (
        typeof entry.action !== 'string'
        || typeof entry.label !== 'string'
        || entry.label.length > 100
        || typeof entry.slug !== 'string'
      ) return null
      rules.push({ action: entry.action, label: entry.label, slug: entry.slug })
    }
    return rules
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isSupportedBlockSlug(value: string): value is GuardrailBuiltinBlockMatch['slug'] {
  return SUPPORTED_BLOCK_SLUGS.has(value as GuardrailBuiltinBlockMatch['slug'])
}

function matchesBuiltin(
  slug: GuardrailBuiltinBlockMatch['slug'],
  text: string,
): boolean {
  if (slug === 'address') return containsGuardrailAddress(text)
  if (slug === 'person-name') return detectGuardrailPersonName(text)
  if (slug === 'regex-prompt-injection') {
    return detectGuardrailPromptInjection(text)
  }
  if (slug === 'email') {
    return /(^|[^\w.+-])[\w.+-]+@[a-z\d-]+(?:\.[a-z\d-]+)+(?=$|[^\w.-]|\.(?=\s|$))/i.test(text)
  }
  if (slug === 'ssn') {
    return /(^|\D)(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}(?!\d)/.test(text)
  }
  if (slug === 'credit-card') {
    return [...text.matchAll(/(?:^|\D)(\d(?:[ -]?\d){12,18})(?!\d)/g)]
      .some((match) => passesLuhn(match[1]?.replaceAll(/[ -]/g, '') ?? ''))
  }
  if (slug === 'ip-address') {
    return [...text.matchAll(/(?:^|[^\d.])(\d{1,3}(?:\.\d{1,3}){3})(?!\d|\.\d)/g)]
      .some((match) => isValidIpv4(match[1] ?? ''))
  }
  return [...text.matchAll(/(?:^|[^\d+])(\+?\d[\d ()-]{8,}\d)(?!\d)/g)]
    .some((match) => {
      const digits = (match[1] ?? '').replaceAll(/\D/g, '')
      return digits.length >= 10 && digits.length <= 15
    })
}

function isExactAllowlisted(text: string, allowlist?: ReadonlyArray<string>) {
  const normalized = text.trim().toLowerCase()
  return normalized.length > 0 && (allowlist ?? []).some(
    (entry) => entry.trim().toLowerCase() === normalized,
  )
}

function isValidIpv4(value: string) {
  const octets = value.split('.')
  return octets.length === 4 && octets.every((octet) => {
    if (!/^\d{1,3}$/.test(octet) || (octet.length > 1 && octet.startsWith('0'))) {
      return false
    }
    return Number(octet) <= 255
  })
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
