import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import {
  checkGuardrailContentPipelineContract,
  serializeGuardrailContentPipelineContract,
} from '../../scripts/check-guardrail-content-pipeline-contract'

const expectedInvariants = [
  'custom_block_enforced',
  'builtin_block_enforced',
  'custom_block_precedes_builtin_block',
  'matched_pii_not_reflected',
  'allowlist_bypasses_custom_block',
  'allowlist_does_not_bypass_builtin_pii',
  'address_block_enforced',
  'person_name_block_enforced',
  'prompt_injection_block_enforced',
  'prompt_injection_allowlist_enforced',
  'malformed_policies_fail_safe_without_throwing',
] as const

const sensitiveOutput = /contract-person|example\.test|blocked phrase|allow this phrase/i

describe('guardrail content pipeline contract checker', () => {
  it('proves the combined custom and builtin policy invariants without network I/O', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    expect(checkGuardrailContentPipelineContract()).toEqual({
      checksFailed: 0,
      checksPassed: 11,
      checksTotal: 11,
      failedInvariants: [],
      invariants: expectedInvariants,
      passed: true,
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('serializes only aggregate invariant names and counts without PII', () => {
    const serialized = serializeGuardrailContentPipelineContract(
      checkGuardrailContentPipelineContract(),
    )
    const json = JSON.stringify(serialized)

    expect(serialized).toEqual({
      checks_failed: 0,
      checks_passed: 11,
      checks_total: 11,
      failed_invariants: [],
      invariants: expectedInvariants,
    })
    expect(Object.keys(serialized).sort()).toEqual([
      'checks_failed',
      'checks_passed',
      'checks_total',
      'failed_invariants',
      'invariants',
    ])
    expect(json).not.toMatch(sensitiveOutput)
    expect(json).not.toMatch(/inputText|contentFilters|contentFilterBuiltins|message|label/i)
  })

  it('runs directly as one safe aggregate JSON document', () => {
    const output = execFileSync(
      process.execPath,
      [
        resolve('node_modules/tsx/dist/cli.mjs'),
        resolve('scripts/check-guardrail-content-pipeline-contract.ts'),
      ],
      { encoding: 'utf8' },
    )
    const lines = output.trim().split('\n')
    const parsed = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>

    expect(lines).toHaveLength(1)
    expect(parsed).toEqual({
      checks_failed: 0,
      checks_passed: 11,
      checks_total: 11,
      failed_invariants: [],
      invariants: expectedInvariants,
    })
    expect(output).not.toMatch(sensitiveOutput)
    expect(output).not.toMatch(/inputText|contentFilters|contentFilterBuiltins|message|label/i)
  })
})
