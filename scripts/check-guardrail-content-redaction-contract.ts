import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

type Sources = Readonly<{
  chat: string
  primitive: string
}>

type ContractCheck = Readonly<{
  invariant: string
  passed: boolean
}>

export type GuardrailContentRedactionContractResult = Readonly<{
  checksFailed: number
  checksPassed: number
  checksTotal: number
  failedInvariants: readonly string[]
  invariants: readonly string[]
  passed: boolean
}>

const primitivePath = 'src/lib/guardrail-content-redaction.ts'
const chatPath = 'src/lib/ai/chat-completions-api.server.ts'

const invariantNames = Object.freeze([
  'only_redact_action_mutates',
  'block_evaluation_precedes_redaction',
  'provider_receives_transformed_copy',
  'original_request_is_not_mutated',
  'replacement_input_and_output_are_bounded',
  'audit_and_response_exclude_raw_match_pattern_and_error',
  'multipart_redaction_changes_text_parts_only',
  'contract_checker_is_offline_and_static',
] as const)

export function checkGuardrailContentRedactionContract(
  providedSources?: Sources,
): GuardrailContentRedactionContractResult {
  const sources = providedSources ?? readRepositorySources()
  const primitive = stripComments(sources.primitive)
  const chat = stripComments(sources.chat)
  const blockIndex = chat.indexOf('evaluateOpenRouterGuardrailContentForRequest')
  const redactIndex = chat.search(
    /\bredactOpenRouterGuardrailContentForRequest\s*\(/,
  )

  const checks: ContractCheck[] = [
    check(
      invariantNames[0],
      /\baction\s*!==?\s*['"]redact['"][\s\S]{0,400}?\b(?:continue|return\s+null)\b/.test(
        primitive,
      ) &&
        !/(?:block|flag)[\s\S]{0,100}(?:replace|redactText|applyReplacement)\s*\(/i.test(
          primitive,
        ),
    ),
    check(
      invariantNames[1],
      blockIndex >= 0 && redactIndex > blockIndex,
    ),
    check(
      invariantNames[2],
      redactIndex >= 0 &&
        /transformedBody\s*=\s*replaceChatGuardrailRedactableTexts\s*\(/.test(
          chat.slice(redactIndex),
        ) &&
        /handleChatCompletion\s*\(\s*transformedBody\b/.test(chat.slice(redactIndex)),
    ),
    check(
      invariantNames[3],
      !/(?:delete\s+input\b|input\.[\w$]+\s*=(?!=)|input\[[^\]]+\]\s*=(?!=))/.test(
        primitive,
      ) &&
        redactIndex >= 0 &&
        /const\s+nextMessages\s*=\s*messages\.map\s*\(/.test(chat) &&
        /return\s*\{\s*\.\.\.body\s*,\s*messages:\s*nextMessages\s*\}/.test(chat) &&
        !/(?:body\.messages|message\.content|part\.text)\s*=(?!=)/.test(chat),
    ),
    check(
      invariantNames[4],
      hasObjectBound(primitive, 'maxReplacements') &&
        hasObjectBound(primitive, 'maxInputLength') &&
        hasObjectBound(primitive, 'maxOutputLength') &&
        /\blabel\.length\s*<=?\s*\d+/.test(primitive),
    ),
    check(
      invariantNames[5],
      redactIndex >= 0 && hasSafeMetadataContract(primitive) &&
        !/\b(?:rawMatch|matchedText|rawPattern|rawError|errorMessage)\b/.test(
          chat.slice(redactIndex, redactionBlockBoundary(chat, redactIndex)),
        ),
    ),
    check(
      invariantNames[6],
      redactIndex >= 0 &&
        /(?:part|value)\.type\s*===?\s*['"]text['"]/.test(chat) &&
        /typeof\s+(?:part|value)\.text\s*===?\s*['"]string['"]/.test(
          chat,
        ) &&
        /:\s*part\b|return\s+part\b/.test(chat),
    ),
    check(invariantNames[7], contractCheckerIsOfflineAndStatic()),
  ]

  const failedInvariants = Object.freeze(
    checks.filter((item) => !item.passed).map((item) => item.invariant),
  )

  return Object.freeze({
    checksFailed: failedInvariants.length,
    checksPassed: checks.length - failedInvariants.length,
    checksTotal: checks.length,
    failedInvariants,
    invariants: invariantNames,
    passed: failedInvariants.length === 0,
  })
}

export function serializeGuardrailContentRedactionContract(
  result: GuardrailContentRedactionContractResult,
) {
  return {
    checks_failed: result.checksFailed,
    checks_passed: result.checksPassed,
    checks_total: result.checksTotal,
    failed_invariants: result.failedInvariants,
    invariants: result.invariants,
  }
}

function readRepositorySources(): Sources {
  return {
    chat: readSource(chatPath),
    primitive: readSource(primitivePath),
  }
}

function readSource(path: string) {
  try {
    return readFileSync(resolve(path), 'utf8')
  } catch {
    return ''
  }
}

function stripComments(source: string) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
}

function hasObjectBound(source: string, name: string) {
  return new RegExp(`\\b${name}\\s*:\\s*[\\d_]+`).test(source)
}

function hasSafeMetadataContract(source: string) {
  const metadata = source.match(
    /type\s+GuardrailContentRedactionMetadata\s*=\s*Readonly\s*<\s*\{([\s\S]*?)\}\s*>/,
  )?.[1]
  return Boolean(
    metadata &&
      /replacementCount/.test(metadata) &&
      !/\b(?:match|matchedText|pattern|error|errorMessage)\b/i.test(metadata),
  )
}

function redactionBlockBoundary(source: string, start: number) {
  const nextStage = source.indexOf('if (responseCacheRequested', start)
  return nextStage >= 0 ? nextStage : source.length
}

function contractCheckerIsOfflineAndStatic() {
  const source = readSource('scripts/check-guardrail-content-redaction-contract.ts')
  const imports = Array.from(
    source.matchAll(/\b(?:from\s+|import\s*\(\s*)['"]([^'"]+)['"]/g),
    (match) => match[1],
  )
  return (
    source.length > 0 &&
    imports.length === 3 &&
    imports.every((specifier) =>
      ['node:fs', 'node:path', 'node:url'].includes(specifier),
    )
  )
}

function check(invariant: string, passed: boolean): ContractCheck {
  return Object.freeze({ invariant, passed })
}

function main() {
  const result = checkGuardrailContentRedactionContract()
  process.stdout.write(
    `${JSON.stringify(serializeGuardrailContentRedactionContract(result))}\n`,
  )
  if (!result.passed) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
