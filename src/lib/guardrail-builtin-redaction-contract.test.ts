import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import {
  checkGuardrailBuiltinRedactionContract,
  serializeGuardrailBuiltinRedactionContract,
} from '../../scripts/check-guardrail-builtin-redaction-contract'

const invariants = [
  'pure_builtin_redaction_module_exists',
  'focused_builtin_redaction_test_exists',
  'provider_bound_redaction_imports_and_uses_builtin_primitive',
  'custom_and_builtin_replacement_counts_are_aggregated',
  'redaction_result_excludes_sensitive_match_and_rule_payloads',
  'chat_redaction_precedes_provider_dispatch',
  'contract_checker_is_offline_and_static',
] as const

const compliantBuiltinModule = String.raw`
  export type GuardrailBuiltinRedactionMetadata = Readonly<{
    replacementCount: number
  }>
  export type GuardrailBuiltinRedactionResult = Readonly<{
    metadata: GuardrailBuiltinRedactionMetadata
    text: string
  }>
  export function applyGuardrailBuiltinRedaction(input: unknown): GuardrailBuiltinRedactionResult {
    return Object.freeze({ text: '[REDACTED]', metadata: { replacementCount: 1 } })
  }
`

const compliantBuiltinTest = String.raw`
  import { applyGuardrailBuiltinRedaction } from '#/lib/guardrail-builtin-redaction'
  describe('applyGuardrailBuiltinRedaction', () => {
    it('returns aggregate evidence', () => applyGuardrailBuiltinRedaction({}))
  })
`

const compliantGuardrailsServer = String.raw`
  import { applyGuardrailBuiltinRedaction } from '#/lib/guardrail-builtin-redaction'
  import { applyGuardrailContentRedaction } from '#/lib/guardrail-content-redaction'
  export async function redactOpenRouterGuardrailContentForRequest(input: Input) {
    let redactionCount = 0
    let texts = [...input.inputTexts]
    for (const row of rows) {
      texts = texts.map((inputText) => {
        const custom = applyGuardrailContentRedaction({ contentFilters: row.contentFilters, inputText })
        redactionCount += custom.metadata.replacementCount
        const builtin = applyGuardrailBuiltinRedaction({ contentFilterBuiltins: row.contentFilterBuiltins, inputText: custom.text })
        redactionCount += builtin.metadata.replacementCount
        return builtin.text
      })
    }
    return Object.freeze({ changed: true, redactionCount, texts: Object.freeze(texts) })
  }
`

const compliantChat = String.raw`
  const redaction = await redactOpenRouterGuardrailContentForRequest({ inputTexts })
  transformedBody = replaceChatGuardrailRedactableTexts(transformedBody, redaction.texts)
  return handleChatCompletion(transformedBody, context)
`

function sources(overrides: Partial<Parameters<typeof checkGuardrailBuiltinRedactionContract>[0]> = {}) {
  return {
    builtinModule: compliantBuiltinModule,
    builtinTest: compliantBuiltinTest,
    chat: compliantChat,
    guardrailsServer: compliantGuardrailsServer,
    ...overrides,
  }
}

describe('guardrail built-in redaction static contract', () => {
  it('accepts pure built-in redaction composed at the provider boundary', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const result = checkGuardrailBuiltinRedactionContract(sources())

    expect(result).toEqual({
      checksFailed: 0,
      checksPassed: 7,
      checksTotal: 7,
      failedInvariants: [],
      invariants,
      passed: true,
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('fails closed when the pure module and focused test do not exist', () => {
    const result = checkGuardrailBuiltinRedactionContract(
      sources({ builtinModule: '', builtinTest: '' }),
    )

    expect(result.failedInvariants).toEqual(
      expect.arrayContaining([
        'pure_builtin_redaction_module_exists',
        'focused_builtin_redaction_test_exists',
      ]),
    )
  })

  it('rejects use outside the provider-bound redaction function', () => {
    const guardrailsServer = compliantGuardrailsServer.replace(
      'const builtin = applyGuardrailBuiltinRedaction',
      'const builtin = passthroughRedaction',
    ) + '\nconst preview = applyGuardrailBuiltinRedaction({})'

    expect(
      checkGuardrailBuiltinRedactionContract(
        sources({ guardrailsServer }),
      ).failedInvariants,
    ).toContain('provider_bound_redaction_imports_and_uses_builtin_primitive')
  })

  it('requires custom and built-in replacement counts to be composed', () => {
    const guardrailsServer = compliantGuardrailsServer.replace(
      'redactionCount += builtin.metadata.replacementCount',
      'void builtin.metadata.replacementCount',
    )

    expect(
      checkGuardrailBuiltinRedactionContract(
        sources({ guardrailsServer }),
      ).failedInvariants,
    ).toContain('custom_and_builtin_replacement_counts_are_aggregated')
  })

  it.each(['matchedText', 'pattern', 'ruleId', 'label', 'rawError'])(
    'rejects a sensitive %s field in the public result',
    (field) => {
      const builtinModule = compliantBuiltinModule.replace(
        'replacementCount: number',
        `replacementCount: number\n    ${field}: string`,
      )
      expect(
        checkGuardrailBuiltinRedactionContract(
          sources({ builtinModule }),
        ).failedInvariants,
      ).toContain('redaction_result_excludes_sensitive_match_and_rule_payloads')
    },
  )

  it('rejects redaction after provider dispatch', () => {
    const chat = String.raw`
      const response = await handleChatCompletion(transformedBody, context)
      const redaction = await redactOpenRouterGuardrailContentForRequest({ inputTexts })
      transformedBody = replaceChatGuardrailRedactableTexts(transformedBody, redaction.texts)
    `
    expect(
      checkGuardrailBuiltinRedactionContract(sources({ chat })).failedInvariants,
    ).toContain('chat_redaction_precedes_provider_dispatch')
  })

  it('serializes aggregate invariant evidence only', () => {
    const serialized = serializeGuardrailBuiltinRedactionContract(
      checkGuardrailBuiltinRedactionContract(sources()),
    )
    expect(serialized).toEqual({
      checks_failed: 0,
      checks_passed: 7,
      checks_total: 7,
      failed_invariants: [],
      invariants,
    })
    expect(JSON.stringify(serialized)).not.toMatch(
      /private@example\.test|matchedText|rawError/,
    )
  })

  it('runs directly as one aggregate JSON document without external I/O', () => {
    let output = ''
    try {
      output = execFileSync(
        process.execPath,
        [
          resolve('node_modules/tsx/dist/cli.mjs'),
          resolve('scripts/check-guardrail-builtin-redaction-contract.ts'),
        ],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      )
    } catch (error) {
      output = String((error as { stdout?: string }).stdout ?? '')
    }

    const lines = output.trim().split('\n')
    const parsed = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>
    expect(lines).toHaveLength(1)
    expect(parsed.checks_total).toBe(7)
    expect(parsed.invariants).toEqual(invariants)
  })
})
