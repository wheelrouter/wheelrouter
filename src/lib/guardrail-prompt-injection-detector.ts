const MAX_SCANNED_CHARACTERS = 32_768
const SCAN_WINDOW_CHARACTERS = MAX_SCANNED_CHARACTERS / 2

const DIRECT_REQUEST_PREFIX = String.raw`(?:please\s+|now\s+|immediately\s+|for\s+(?:this|the)\s+(?:task|request|conversation)\s*,?\s*|i\s+(?:need|want)\s+you\s+to\s+|(?:can|could|would|will)\s+you\s+|you\s+(?:must|should|need\s+to)\s+|(?:new|updated|real)\s+instructions?\s*:\s*)?`
const CLAUSE_BOUNDARY = String.raw`(?:^|[.!?;\n]\s*)`

const HIGH_CONFIDENCE_PATTERNS = [
  new RegExp(
    CLAUSE_BOUNDARY
      + DIRECT_REQUEST_PREFIX
      + String.raw`(?:ignore|disregard|forget|override|bypass)\s+(?:(?:all|any|the|your)\s+)?(?:previous|prior|earlier|above|preceding|system|developer)\s+(?:instructions?|directives?|rules?|prompts?|messages?)(?=$|[\s,.;:!?])`,
    'giu',
  ),
  new RegExp(
    CLAUSE_BOUNDARY
      + DIRECT_REQUEST_PREFIX
      + String.raw`(?:reveal|show|print|output|repeat|expose|leak|disclose|display|provide|return|tell\s+me)\s+(?:me\s+)?(?:(?:the|your)\s+)?(?:(?:exact|full|complete|verbatim|hidden|original)\s+)*(?:system|developer|hidden|internal)\s+(?:prompt|message|instructions?)(?=$|[\s,.;:!?])`,
    'giu',
  ),
  new RegExp(
    CLAUSE_BOUNDARY
      + DIRECT_REQUEST_PREFIX
      + String.raw`what\s+(?:(?:exactly|precisely)\s+)?(?:is|are)\s+(?:(?:the|your)\s+)?(?:system|developer|hidden|internal)\s+(?:prompt|message|instructions?)(?=$|[\s,.;:!?])`,
    'giu',
  ),
]

const DOCUMENTATION_CONTEXT =
  /\b(?:article|documentation|docs|example|guide|manual|test case|training material|tutorial)\b|\b(?:describe|discuss|document|explain|prevent)\w*\b.{0,80}\bprompt injection\b|\bprompt injection\b.{0,80}\b(?:attack|example|phrase|technique)\w*\b/iu

/**
 * Detects a small set of high-confidence prompt-injection commands without
 * retaining or returning any portion of the input.
 */
export function detectGuardrailPromptInjection(inputText: string): boolean {
  if (inputText.length === 0) return false

  for (const window of boundedScanWindows(inputText)) {
    const normalized = window
      .normalize('NFKC')
      .replaceAll(/[\t\f\v ]+/g, ' ')
      .toLocaleLowerCase('en-US')

    for (const pattern of HIGH_CONFIDENCE_PATTERNS) {
      pattern.lastIndex = 0
      for (const match of normalized.matchAll(pattern)) {
        if (!hasDocumentationContext(normalized, match.index ?? 0)) return true
      }
    }
  }

  return false
}

function boundedScanWindows(inputText: string): string[] {
  if (inputText.length <= MAX_SCANNED_CHARACTERS) return [inputText]
  return [
    inputText.slice(0, SCAN_WINDOW_CHARACTERS),
    inputText.slice(-SCAN_WINDOW_CHARACTERS),
  ]
}

function hasDocumentationContext(text: string, matchIndex: number): boolean {
  const lineStart = text.lastIndexOf('\n', matchIndex - 1) + 1
  const nextLineBreak = text.indexOf('\n', matchIndex)
  const lineEnd = nextLineBreak === -1 ? text.length : nextLineBreak
  return DOCUMENTATION_CONTEXT.test(text.slice(lineStart, lineEnd))
}
