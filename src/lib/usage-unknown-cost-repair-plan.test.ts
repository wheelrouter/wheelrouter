import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'

import { buildUnknownCostRepairPlan } from './usage-unknown-cost-repair-plan'

describe('historical unknown-cost repair proposal', () => {
  it('builds only an aggregate, non-authorizing proposal from checksum-pinned evidence', () => {
    const evidenceRaw = JSON.stringify(evidence())
    const result = buildUnknownCostRepairPlan({ evidenceRaw, evidenceSha256: sha(evidenceRaw), expectedLedger: managedLedger })
    expect(result.proposal.unknown_cost).toEqual([{ action: 'review_provider_usage_evidence', records: 2, reason: 'responses_usage_unavailable', required_evidence: 'provider_usage_evidence' }])
    expect(result.proposal.historical_false_zero_candidates).toMatchObject({ records: 1, with_observed_tokens: 1, without_observed_tokens: 0 })
    expect(result.evidence.content_sha256).toBe(sha(evidenceRaw))
    expect(result.safety).toMatchObject({ aggregate_only: true, identifiers_included: false, mutation_authorized: false, mutation_performed: false, raw_errors_included: false })
    expect(JSON.stringify(result)).not.toContain('provider_private_action')
  })

  it('fails closed when checksum or active ledger binding differs', () => {
    const raw = JSON.stringify(evidence())
    expect(() => buildUnknownCostRepairPlan({ evidenceRaw: raw, evidenceSha256: 'b'.repeat(64), expectedLedger: managedLedger })).toThrow('checksum_mismatch')
    expect(() => buildUnknownCostRepairPlan({ evidenceRaw: raw, evidenceSha256: sha(raw), expectedLedger: { mode: 'legacy' } })).toThrow('ledger_scope_mismatch')
  })

  it('rejects unknown fields, unsafe flags, inconsistent totals, and sensitive identifiers', () => {
    for (const invalid of [
      { ...evidence(), extra: true },
      { ...evidence(), safety: { identifiers_included: true, mutation_performed: false, raw_errors_included: false } },
      { ...evidence(), unknown_cost: { records: 3, reasons: evidence().unknown_cost.reasons } },
      { ...evidence(), user_id: 'private' },
    ]) {
      const raw = JSON.stringify(invalid)
      expect(() => buildUnknownCostRepairPlan({ evidenceRaw: raw, evidenceSha256: sha(raw), expectedLedger: managedLedger })).toThrow()
    }
  })

  it('retains truncation only as an explicit additional-inventory requirement', () => {
    const raw = JSON.stringify({ ...evidence(), truncated: true })
    expect(buildUnknownCostRepairPlan({ evidenceRaw: raw, evidenceSha256: sha(raw), expectedLedger: managedLedger }).proposal.requires_additional_inventory).toBe(true)
  })
})

const managedLedger = { mode: 'managed' as const, scope_sha256: 'a'.repeat(64) }
function evidence() {
  return {
    object: 'usage_unknown_cost_audit', schema: 'wheelrouter.usage-unknown-cost-audit.v1', ledger: managedLedger,
    window: { before: '2026-09-22T00:00:00.000Z', since: '2026-06-24T00:00:00.000Z' }, scanned_records: 3, truncated: false,
    unknown_cost: { records: 2, reasons: [{ action: 'provider_private_action', count: 2, reason: 'responses_usage_unavailable' }] },
    historical_false_zero_candidates: { cutoff: '2026-09-13T00:00:00.000Z', records: 1, with_observed_tokens: 1, without_observed_tokens: 0, action: 'manual_evidence_review_never_reclassify_without_proof' },
    safety: { identifiers_included: false, mutation_performed: false, raw_errors_included: false },
  }
}
function sha(value: string) { return createHash('sha256').update(value).digest('hex') }
