import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const personalFirstSuccessSmoke = readFileSync(
  'scripts/smoke/personal-first-success.ts',
  'utf8',
)
const liveEvidenceGate = readFileSync(
  'scripts/check-personal-first-success-live-evidence.ts',
  'utf8',
)
const liveEvidenceGatePath = resolve(
  'scripts/check-personal-first-success-live-evidence.ts',
)
const tsxLoaderPath = createRequire(import.meta.url).resolve('tsx')

function buildLiveEvidenceArtifact() {
  return {
    controlled_provider_fixture: { enabled: false },
    post_success_evidence: {
      activity_event_generation_id: 'gen-live',
      billing_ledger_found: true,
      billing_ledger_usage_event_id: 'gen-live' as string | null,
      credits_balance_delta_micro_usd: 1,
      credits_delta_reconciled: true,
      credits_reconciled: true,
      credits_total_credits_after_micro_usd: 5_000_000,
      credits_total_credits_before_micro_usd: 5_000_000,
      credits_total_usage_delta_micro_usd: 1,
      create_receipt_workspace_id: 'workspace-live',
      created_api_key_id: 'key-live',
      expected_workspace_id: 'workspace-live',
      generation_api_key_id: 'key-live',
      generation_debit_amount_micro_usd: -1,
      generation_debit_row_count: 1,
      generation_debit_type: 'debit',
      generation_error: null,
      generation_id: 'gen-live',
      generation_model: 'provider/model-live',
      generation_provider_name: 'provider-live',
      generation_provider_request_id: 'provider-request-live',
      generation_total_tokens: 3,
      generation_workspace_id: 'workspace-live',
      key_status_id: 'key-live',
      key_status_workspace_id: 'workspace-live',
      provider_request_id: 'provider-request-live',
      response_total_tokens: 3,
      source: 'live_provider',
      status: 'verified',
      usage_cost_micro_usd: 1,
    },
    ready: true,
    runtime_blockers: [],
    status: 'passed',
  }
}

function runLiveEvidenceGate(artifact: unknown) {
  const cwd = mkdtempSync(`${tmpdir()}/first-success-evidence-`)
  const artifactDirectory = resolve(cwd, '.artifacts/automation')
  mkdirSync(artifactDirectory, { recursive: true })
  writeFileSync(
    resolve(
      artifactDirectory,
      'openrouter-personal-first-success-live-smoke.json',
    ),
    JSON.stringify(artifact),
  )

  try {
    return execFileSync(
      process.execPath,
      ['--import', tsxLoaderPath, liveEvidenceGatePath],
      {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    )
  } finally {
    rmSync(cwd, { force: true, recursive: true })
  }
}

describe('production personal first-success evidence contract', () => {
  it('requires the persisted generation to have no accounting error', () => {
    expect(
      personalFirstSuccessSmoke.includes(
        'generation_error: null as string | null',
      ),
      'the live artifact must expose the persisted generation error',
    ).toBe(true)
    expect(
      personalFirstSuccessSmoke.includes(
        'postSuccessEvidence.generation_error = readString(generationData.error)',
      ),
      'the smoke must read the generation error from server metadata',
    ).toBe(true)
    expect(
      personalFirstSuccessSmoke.includes(
        'postSuccessEvidence.generation_error === null',
      ),
      'verified first success must require a generation without errors',
    ).toBe(true)
  })

  it('rejects a live-evidence artifact whose generation carries an error', () => {
    expect(
      liveEvidenceGate.includes(
        'readString(evidence.generation_error) === null',
      ),
      'the live gate must reject persisted generation errors',
    ).toBe(true)
    expect(
      liveEvidenceGate.includes(
        '"generation must not carry an accounting error"',
      ),
      'the live gate must report an actionable accounting-error failure',
    ).toBe(true)
    expect(
      liveEvidenceGate.includes(
        'generation_error: "stream_usage_unavailable"',
      ),
      'the live-gate self-test must exercise a settlement error',
    ).toBe(true)
  })

  it('rejects positive-cost usage without an exact generation ledger debit', () => {
    expect(runLiveEvidenceGate(buildLiveEvidenceArtifact())).toContain(
      'Personal first-success live evidence passed.',
    )

    const missingLedger = buildLiveEvidenceArtifact()
    missingLedger.post_success_evidence.billing_ledger_found = false
    missingLedger.post_success_evidence.billing_ledger_usage_event_id = null
    missingLedger.post_success_evidence.generation_debit_amount_micro_usd = 0
    missingLedger.post_success_evidence.generation_debit_row_count = 0
    missingLedger.post_success_evidence.generation_debit_type = ''

    expect(() => runLiveEvidenceGate(missingLedger)).toThrow(
      expect.objectContaining({
        stderr: expect.stringContaining(
          'positive-cost usage must reference the generation ledger entry',
        ),
      }),
    )
  })
})
