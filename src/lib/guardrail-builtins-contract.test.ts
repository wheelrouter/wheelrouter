import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import {
  checkGuardrailBuiltinsContract,
  serializeGuardrailBuiltinsContract,
} from '../../scripts/check-guardrail-builtins-contract'

const expectedInvariants = [
  'email_blocks',
  'ssn_blocks',
  'credit_card_blocks',
  'ip_address_blocks',
  'phone_blocks',
  'redact_action_does_not_block',
  'flag_action_does_not_block',
  'ambiguous_person_name_does_not_block',
  'ambiguous_address_does_not_block',
  'ambiguous_prompt_injection_does_not_block',
  'invalid_luhn_card_does_not_block',
  'invalid_ipv4_does_not_block',
  'malformed_json_does_not_block',
] as const

describe('guardrail builtin runtime contract checker', () => {
  it('proves blocking and conservative nonblocking behavior without I/O', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    expect(checkGuardrailBuiltinsContract()).toEqual({
      checksFailed: 0,
      checksPassed: 13,
      checksTotal: 13,
      failedInvariants: [],
      invariants: expectedInvariants,
      passed: true,
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('serializes aggregate invariant names without input or matched PII', () => {
    const serialized = serializeGuardrailBuiltinsContract(
      checkGuardrailBuiltinsContract(),
    )
    const json = JSON.stringify(serialized)

    expect(serialized).toEqual({
      checks_failed: 0,
      checks_passed: 13,
      checks_total: 13,
      database_operations: 0,
      failed_invariants: [],
      invariants: expectedInvariants,
      mode: 'offline',
      network_operations: 0,
      object: 'guardrail_builtins_contract',
      passed: true,
      provider_operations: 0,
    })
    expect(json).not.toMatch(/alice|123-45|4242|203\.0\.113|415|Main Street/i)
    expect(json).not.toMatch(/inputText|contentFilterBuiltins|label|matched/i)
  })

  it('runs directly as a successful offline CLI with one safe JSON document', () => {
    const output = execFileSync(
      process.execPath,
      [
        resolve('node_modules/tsx/dist/cli.mjs'),
        resolve('scripts/check-guardrail-builtins-contract.ts'),
      ],
      { encoding: 'utf8' },
    )
    const lines = output.trim().split('\n')
    const parsed = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>

    expect(lines).toHaveLength(1)
    expect(parsed).toMatchObject({
      checks_failed: 0,
      checks_passed: 13,
      checks_total: 13,
      database_operations: 0,
      failed_invariants: [],
      invariants: expectedInvariants,
      mode: 'offline',
      network_operations: 0,
      passed: true,
      provider_operations: 0,
    })
    expect(output).not.toMatch(/alice|123-45|4242|203\.0\.113|415|Main Street/i)
    expect(output).not.toMatch(/inputText|contentFilterBuiltins|label|matched/i)
  })
})
