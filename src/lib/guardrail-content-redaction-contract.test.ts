import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import {
  checkGuardrailContentRedactionContract,
  serializeGuardrailContentRedactionContract,
} from '../../scripts/check-guardrail-content-redaction-contract'

const invariants = [
  'only_redact_action_mutates',
  'block_evaluation_precedes_redaction',
  'provider_receives_transformed_copy',
  'original_request_is_not_mutated',
  'replacement_input_and_output_are_bounded',
  'audit_and_response_exclude_raw_match_pattern_and_error',
  'multipart_redaction_changes_text_parts_only',
  'contract_checker_is_offline_and_static',
] as const

const compliantPrimitive = String.raw`
  const GUARDRAIL_REDACTION_LIMITS = {
    maxReplacements: 1_000,
    maxInputLength: 32_000,
    maxOutputLength: 32_000,
  }
  type GuardrailContentRedactionMetadata = Readonly<{
    replacementCount: number
    rulesApplied: number
  }>
  export function applyGuardrailContentRedaction(input: Record<string, unknown>) {
    for (const rule of readRules()) {
      if (rule.action !== 'redact') continue
      const replacement = rule.label.length <= 64 ? rule.label : '[REDACTED]'
      redactText(input.inputText, replacement, GUARDRAIL_REDACTION_LIMITS)
    }
    const metadata: GuardrailContentRedactionMetadata = { replacementCount: 1, rulesApplied: 1 }
    return { text: '[REDACTED]', metadata }
  }
`

const compliantChat = String.raw`
  const blockDecision = await evaluateOpenRouterGuardrailContentForRequest({ inputText })
  if (blockDecision) return createGuardrailRuntimeError(blockDecision)
  const redaction = await redactOpenRouterGuardrailContentForRequest({ inputTexts })
  const nextMessages = transformedBody.messages.map((message) => ({
    ...message,
    content: Array.isArray(message.content)
      ? message.content.map((part) => part.type === 'text' && typeof part.text === 'string'
          ? { ...part, text: applyGuardrailContentRedaction(part.text).text }
          : part)
      : message.content,
  }))
  transformedBody = replaceChatGuardrailRedactableTexts(
    { ...transformedBody, messages: nextMessages },
    redaction.texts,
  )
  return handleChatCompletion(transformedBody, context)
  function replaceChatGuardrailRedactableTexts(body, replacements) {
    const messages = body.messages
    const nextMessages = messages.map((message) => ({ ...message }))
    return { ...body, messages: nextMessages }
  }
`

describe('guardrail content redaction static contract', () => {
  it('accepts a bounded, copy-on-write, text-only redaction boundary without I/O', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const result = checkGuardrailContentRedactionContract({
      chat: compliantChat,
      primitive: compliantPrimitive,
    })

    expect(result).toEqual({
      checksFailed: 0,
      checksPassed: 8,
      checksTotal: 8,
      failedInvariants: [],
      invariants,
      passed: true,
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it.each([
    ['non-redact mutation', compliantPrimitive.replace("rule.action !== 'redact'", "rule.action !== 'block'")],
    ['input mutation', `${compliantPrimitive}\ninput.messages = []`],
  ])('rejects unsafe primitive source: %s', (_name, primitive) => {
    expect(checkGuardrailContentRedactionContract({
      chat: compliantChat,
      primitive,
    }).passed).toBe(false)
  })

  it('rejects mutation of non-text multipart content', () => {
    const chat = compliantChat.replace("part.type === 'text'", "part.type === 'image_url'")
    expect(checkGuardrailContentRedactionContract({
      chat,
      primitive: compliantPrimitive,
    }).failedInvariants).toContain('multipart_redaction_changes_text_parts_only')
  })

  it('rejects redaction before blocking and a provider call with the original body', () => {
    const result = checkGuardrailContentRedactionContract({
      chat: String.raw`
        const redaction = await redactOpenRouterGuardrailContentForRequest({ inputTexts })
        transformedBody = replaceChatGuardrailRedactableTexts(transformedBody, redaction.texts)
        const blockDecision = await evaluateOpenRouterGuardrailContentForRequest({ inputText })
        return handleChatCompletion(originalBody, context)
      `,
      primitive: compliantPrimitive,
    })

    expect(result.failedInvariants).toEqual(
      expect.arrayContaining([
        'block_evaluation_precedes_redaction',
        'provider_receives_transformed_copy',
      ]),
    )
  })

  it('fails closed when the planned primitive does not exist yet', () => {
    const result = checkGuardrailContentRedactionContract({
      chat: compliantChat,
      primitive: '',
    })

    expect(result.passed).toBe(false)
    expect(result.failedInvariants).toContain('only_redact_action_mutates')
  })

  it('serializes only aggregate invariant evidence', () => {
    const serialized = serializeGuardrailContentRedactionContract(
      checkGuardrailContentRedactionContract({
        chat: compliantChat,
        primitive: compliantPrimitive,
      }),
    )

    expect(serialized).toEqual({
      checks_failed: 0,
      checks_passed: 8,
      checks_total: 8,
      failed_invariants: [],
      invariants,
    })
    expect(JSON.stringify(serialized)).not.toMatch(/provider\.invalid|rawError|errorMessage/i)
  })

  it('runs directly as one aggregate JSON document without external I/O', () => {
    let output = ''
    try {
      output = execFileSync(
        process.execPath,
        [
          resolve('node_modules/tsx/dist/cli.mjs'),
          resolve('scripts/check-guardrail-content-redaction-contract.ts'),
        ],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      )
    } catch (error) {
      output = String((error as { stdout?: string }).stdout ?? '')
    }

    const lines = output.trim().split('\n')
    const parsed = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>
    expect(lines).toHaveLength(1)
    expect(parsed.checks_total).toBe(8)
    expect(parsed.invariants).toEqual(invariants)
    expect(output).not.toMatch(/provider\.invalid|rawError|errorMessage/i)
  })
})
