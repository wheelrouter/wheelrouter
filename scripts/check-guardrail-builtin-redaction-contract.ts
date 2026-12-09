import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

type Sources = Readonly<{
  builtinModule: string
  builtinTest: string
  chat: string
  guardrailsServer: string
}>

type ContractCheck = Readonly<{
  invariant: string
  passed: boolean
}>

export type GuardrailBuiltinRedactionContractResult = Readonly<{
  checksFailed: number
  checksPassed: number
  checksTotal: number
  failedInvariants: readonly string[]
  invariants: readonly string[]
  passed: boolean
}>

const builtinModulePath = 'src/lib/guardrail-builtin-redaction.ts'
const builtinTestPath = 'src/lib/guardrail-builtin-redaction.test.ts'
const guardrailsServerPath = 'src/lib/guardrails.server.ts'
const chatPath = 'src/lib/ai/chat-completions-api.server.ts'

const invariantNames = Object.freeze([
  'pure_builtin_redaction_module_exists',
  'focused_builtin_redaction_test_exists',
  'provider_bound_redaction_imports_and_uses_builtin_primitive',
  'custom_and_builtin_replacement_counts_are_aggregated',
  'redaction_result_excludes_sensitive_match_and_rule_payloads',
  'chat_redaction_precedes_provider_dispatch',
  'contract_checker_is_offline_and_static',
] as const)

export function checkGuardrailBuiltinRedactionContract(
  providedSources?: Sources,
): GuardrailBuiltinRedactionContractResult {
  const rawSources = providedSources ?? readRepositorySources()
  const builtinModule = stripComments(rawSources.builtinModule)
  const builtinTest = stripComments(rawSources.builtinTest)
  const guardrailsServer = stripComments(rawSources.guardrailsServer)
  const chat = stripComments(rawSources.chat)
  const providerBoundFunction = extractFunction(
    guardrailsServer,
    'redactOpenRouterGuardrailContentForRequest',
  )
  const resultTypes = extractRedactionResultTypes(builtinModule)
  const redactionIndex = chat.search(
    /\bredactOpenRouterGuardrailContentForRequest\s*\(/,
  )
  const replacementIndex = chat.indexOf(
    'replaceChatGuardrailRedactableTexts',
    redactionIndex,
  )
  const providerIndex = firstProviderDispatchIndex(chat, redactionIndex)

  const checks: ContractCheck[] = [
    check(
      invariantNames[0],
      builtinModule.length > 0 &&
        /export\s+(?:function|const)\s+applyGuardrailBuiltinRedaction\b/.test(
          builtinModule,
        ) &&
        !hasRuntimeIoImport(builtinModule),
    ),
    check(
      invariantNames[1],
      builtinTest.length > 0 &&
        /(?:from\s+['"][^'"]*guardrail-builtin-redaction['"]|applyGuardrailBuiltinRedaction\s*\()/.test(
          builtinTest,
        ) &&
        /\b(?:describe|it|test)\s*\(/.test(builtinTest),
    ),
    check(
      invariantNames[2],
      /import\s*\{[^}]*\bapplyGuardrailBuiltinRedaction\b[^}]*\}\s*from\s*['"]#\/lib\/guardrail-builtin-redaction['"]/.test(
        guardrailsServer,
      ) &&
        /\bapplyGuardrailBuiltinRedaction\s*\(/.test(providerBoundFunction),
    ),
    check(
      invariantNames[3],
      /\bapplyGuardrailContentRedaction\s*\(/.test(providerBoundFunction) &&
        /\bapplyGuardrailBuiltinRedaction\s*\(/.test(providerBoundFunction) &&
        countReplacementAggregations(providerBoundFunction) >= 2 &&
        /\bredactionCount\b/.test(providerBoundFunction),
    ),
    check(
      invariantNames[4],
      hasAggregateOnlyResult(resultTypes) &&
        !hasSensitivePayloadField(resultTypes) &&
        !hasSensitivePayloadField(extractReturnedObject(providerBoundFunction)),
    ),
    check(
      invariantNames[5],
      redactionIndex >= 0 &&
        replacementIndex > redactionIndex &&
        providerIndex > replacementIndex &&
        /transformedBody\s*=\s*replaceChatGuardrailRedactableTexts\s*\(/.test(
          chat.slice(redactionIndex, providerIndex),
        ),
    ),
    check(invariantNames[6], contractCheckerIsOfflineAndStatic()),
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

export function serializeGuardrailBuiltinRedactionContract(
  result: GuardrailBuiltinRedactionContractResult,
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
    builtinModule: readSource(builtinModulePath),
    builtinTest: readSource(builtinTestPath),
    chat: readSource(chatPath),
    guardrailsServer: readSource(guardrailsServerPath),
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

function extractFunction(source: string, name: string) {
  const start = source.search(
    new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s+${name}\\b`),
  )
  if (start < 0) return ''
  const parametersStart = source.indexOf('(', start)
  const parametersEnd = findBalancedEnd(source, parametersStart, '(', ')')
  const bodyStart = source.indexOf('{', parametersEnd + 1)
  const bodyEnd = findBalancedEnd(source, bodyStart, '{', '}')
  return bodyEnd < 0 ? '' : source.slice(start, bodyEnd + 1)
}

function findBalancedEnd(
  source: string,
  start: number,
  opening: string,
  closing: string,
) {
  if (start < 0 || source[start] !== opening) return -1
  let depth = 0
  let quote = ''
  for (let index = start; index < source.length; index += 1) {
    const character = source[index]
    if (quote) {
      if (character === '\\') index += 1
      else if (character === quote) quote = ''
      continue
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character
      continue
    }
    if (character === opening) depth += 1
    if (character === closing) depth -= 1
    if (depth === 0) return index
  }
  return -1
}

function extractRedactionResultTypes(source: string) {
  return Array.from(
    source.matchAll(
      /(?:export\s+)?type\s+\w*Redaction(?:Result|Metadata)\w*\s*=\s*Readonly\s*<\s*\{([\s\S]*?)\}\s*>/g,
    ),
    (match) => match[1] ?? '',
  ).join('\n')
}

function extractReturnedObject(source: string) {
  return Array.from(
    source.matchAll(/return\s+(?:Object\.freeze\s*\(\s*)?\{([\s\S]*?)\}\s*\)?/g),
    (match) => match[1] ?? '',
  ).join('\n')
}

function countReplacementAggregations(source: string) {
  return Array.from(
    source.matchAll(
      /redactionCount\s*\+=\s*\w+(?:\.metadata\.replacementCount|\.redactionCount)\b/g,
    ),
  ).length
}

function hasAggregateOnlyResult(source: string) {
  return /\b(?:replacementCount|redactionCount)\s*:\s*number\b/.test(source) &&
    /\btext\s*:\s*string\b/.test(source)
}

function hasSensitivePayloadField(source: string) {
  return /\b(?:match|matchedText|pattern|rule|ruleId|label|rawError|errorMessage)\s*[?:]\s*/i.test(
    source,
  )
}

function hasRuntimeIoImport(source: string) {
  const imports = Array.from(
    source.matchAll(/\b(?:from\s+|import\s*\(\s*)['"]([^'"]+)['"]/g),
    (match) => match[1] ?? '',
  )
  return imports.some(
    (specifier) =>
      specifier.startsWith('node:fs') ||
      specifier.startsWith('node:http') ||
      specifier.startsWith('node:https') ||
      specifier.startsWith('#/db') ||
      specifier.includes('.server'),
  ) || /\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(/.test(source)
}

function firstProviderDispatchIndex(source: string, start: number) {
  if (start < 0) return -1
  const candidates = [
    source.indexOf('handleChatCompletion(transformedBody', start),
    source.indexOf('executeProvider', start),
    source.indexOf('dispatchProvider', start),
  ].filter((index) => index >= 0)
  return candidates.length > 0 ? Math.min(...candidates) : -1
}

function contractCheckerIsOfflineAndStatic() {
  const source = readSource(
    'scripts/check-guardrail-builtin-redaction-contract.ts',
  )
  const imports = Array.from(
    source.matchAll(/\b(?:from\s+|import\s*\(\s*)['"]([^'"]+)['"]/g),
    (match) => match[1],
  )
  return source.length > 0 &&
    imports.length === 3 &&
    imports.every((specifier) =>
      ['node:fs', 'node:path', 'node:url'].includes(specifier),
    )
}

function check(invariant: string, passed: boolean): ContractCheck {
  return Object.freeze({ invariant, passed })
}

function main() {
  const result = checkGuardrailBuiltinRedactionContract()
  process.stdout.write(
    `${JSON.stringify(serializeGuardrailBuiltinRedactionContract(result))}\n`,
  )
  if (!result.passed) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
