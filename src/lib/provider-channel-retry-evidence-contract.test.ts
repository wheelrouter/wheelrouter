import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import {
  checkProviderChannelRetryEvidenceContract,
  serializeProviderChannelRetryEvidenceContract,
} from '../../scripts/check-provider-channel-retry-evidence-contract'

describe('managed Provider Channel retry evidence contract checker', () => {
  it('proves every retry authorization invariant using the runtime policy and receipt builder', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    const result = checkProviderChannelRetryEvidenceContract()

    expect(result).toEqual({
      checksFailed: 0,
      checksPassed: 11,
      checksTotal: 11,
      invariants: [
        { invariant: 'complete_evidence_authorizes_retry', passed: true },
        { invariant: 'committed_evidence_required', passed: true },
        { invariant: 'finalized_attempt_required', passed: true },
        { invariant: 'zero_prompt_tokens_required', passed: true },
        { invariant: 'zero_completion_tokens_required', passed: true },
        { invariant: 'zero_total_tokens_required', passed: true },
        { invariant: 'zero_upstream_cost_required', passed: true },
        { invariant: 'settled_reservation_required', passed: true },
        { invariant: 'zero_reserved_tokens_required', passed: true },
        { invariant: 'exact_attempt_identity_required', passed: true },
        { invariant: 'exact_reservation_identity_required', passed: true },
      ],
      passed: true,
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('serializes safe aggregate evidence without runtime identities', () => {
    const serialized = serializeProviderChannelRetryEvidenceContract(
      checkProviderChannelRetryEvidenceContract(),
    )
    const json = JSON.stringify(serialized)

    expect(serialized).toMatchObject({
      checks_failed: 0,
      checks_passed: 11,
      checks_total: 11,
      database_operations: 0,
      mode: 'offline',
      network_operations: 0,
      object: 'provider_channel_retry_evidence_contract',
      passed: true,
      provider_operations: 0,
    })
    expect(json).not.toMatch(/requestId|attemptId|channelId/i)
    expect(json).not.toContain('contract-request')
    expect(json).not.toContain('contract-attempt')
    expect(json).not.toContain('contract-channel')
    expect(json).not.toContain('contract-reservation')
  })

  it('runs directly as a successful offline CLI with one JSON document', () => {
    const output = execFileSync(
      process.execPath,
      [
        resolve('node_modules/tsx/dist/cli.mjs'),
        resolve('scripts/check-provider-channel-retry-evidence-contract.ts'),
      ],
      { encoding: 'utf8' },
    )
    const lines = output.trim().split('\n')
    const parsed = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>

    expect(lines).toHaveLength(1)
    expect(parsed).toMatchObject({
      checks_failed: 0,
      checks_passed: 11,
      database_operations: 0,
      mode: 'offline',
      network_operations: 0,
      passed: true,
      provider_operations: 0,
    })
    expect(output).not.toMatch(/requestId|attemptId|channelId/i)
  })
})
