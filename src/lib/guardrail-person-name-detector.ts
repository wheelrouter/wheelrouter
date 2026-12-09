const MAX_INPUT_LENGTH = 65_536
const MAX_LABELS_TO_SCAN = 100

const LABEL_PATTERN = String.raw`(?:^|[^\p{L}\p{M}])(?<label>full[ \t]+name|customer[ \t]+name|patient[ \t]+name|employee[ \t]+name|name|customer|patient|employee)[ \t]*(?::|=|-|\bis\b)[ \t]*`
const NAME_TOKEN_PATTERN = String.raw`[\p{Script=Latin}\p{M}]+(?:['’-][\p{Script=Latin}\p{M}]+)*`

const DISALLOWED_LABEL_PREFIXES = new Set([
  'app',
  'application',
  'brand',
  'class',
  'company',
  'file',
  'function',
  'guardrail',
  'model',
  'organization',
  'product',
  'project',
  'provider',
  'system',
  'team',
  'variable',
  'workspace',
])

const DISALLOWED_NAME_WORDS = new Set([
  'anthropic',
  'best',
  'brown',
  'chatgpt',
  'claude',
  'deepseek',
  'fox',
  'gemini',
  'gpt',
  'grok',
  'haiku',
  'latest',
  'llama',
  'mistral',
  'model',
  'none',
  'null',
  'openai',
  'opus',
  'qwen',
  'quick',
  'sonnet',
  'the',
  'this',
  'unknown',
])

/**
 * Detects only explicitly labelled, plausible person names. The boolean-only
 * result keeps matched personal data out of caller-visible values.
 */
export function detectGuardrailPersonName(input: unknown): boolean {
  if (
    typeof input !== 'string'
    || input.length === 0
    || input.length > MAX_INPUT_LENGTH
  ) {
    return false
  }

  const labelPattern = new RegExp(LABEL_PATTERN, 'giu')
  let labelsScanned = 0

  for (const match of input.matchAll(labelPattern)) {
    labelsScanned += 1
    if (labelsScanned > MAX_LABELS_TO_SCAN) return false

    const label = match.groups?.label
    if (!label) continue

    const labelOffset = match[0].indexOf(label)
    const labelStart = (match.index ?? 0) + labelOffset
    if (hasDisallowedLabelPrefix(input, labelStart)) continue

    const candidateStart = (match.index ?? 0) + match[0].length
    if (hasPlausibleName(input.slice(candidateStart, candidateStart + 256))) {
      return true
    }
  }

  return false
}

function hasDisallowedLabelPrefix(input: string, labelStart: number): boolean {
  const prefix = input.slice(Math.max(0, labelStart - 32), labelStart)
  const precedingWord = prefix.match(/([\p{L}\p{M}-]+)[ \t]+$/u)?.[1]
  return precedingWord
    ? DISALLOWED_LABEL_PREFIXES.has(precedingWord.toLocaleLowerCase('en-US'))
    : false
}

function hasPlausibleName(value: string): boolean {
  const candidatePattern = new RegExp(
    `^(${NAME_TOKEN_PATTERN}(?:[ \\t]+${NAME_TOKEN_PATTERN}){1,4})(?![\\p{L}\\p{M}\\p{N}_'’-])`,
    'u',
  )
  const candidate = candidatePattern.exec(value)?.[1]
  if (!candidate) return false

  const tokens = candidate.split(/[ \t]+/u)
  if (tokens.length < 2 || tokens.length > 4) return false

  return tokens.every(isPlausibleNameToken)
}

function isPlausibleNameToken(token: string): boolean {
  if (token.length > 40 || !/^\p{Lu}/u.test(token) || !/\p{Ll}/u.test(token)) {
    return false
  }

  const normalized = token.replaceAll(/['’-]/g, '').toLocaleLowerCase('en-US')
  if (DISALLOWED_NAME_WORDS.has(normalized)) return false

  const segments = token.split(/['’-]/u)
  return segments.every((segment, index) => {
    if (!segment || !/^\p{Lu}[\p{Script=Latin}\p{M}]*$/u.test(segment)) {
      return false
    }
    return segment.length > 1 || (index === 0 && segments.length > 1)
  })
}
