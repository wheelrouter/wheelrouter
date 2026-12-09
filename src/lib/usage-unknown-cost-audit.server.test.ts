import { describe, expect, it, vi } from 'vitest'

import { auditUnknownUsageCosts } from './usage-unknown-cost-audit.server'

const before = new Date('2026-09-22T00:00:00.000Z')
const since = new Date('2026-06-24T00:00:00.000Z')

describe('unknown usage cost operator audit', () => {
  it('classifies unknown costs and historical zero candidates without returning sensitive evidence', async () => {
    const loadCandidates = vi.fn().mockResolvedValue([
      row({ apiType: 'embeddings', costMicroUsd: null, errorMessage: 'private upstream error', isByok: true }),
      row({ costMicroUsd: null, errorMessage: 'response_usage_unavailable' }),
      row({ costMicroUsd: 0, createdAt: new Date('2026-09-01T00:00:00.000Z'), totalTokens: 12, isByok: true, apiType: 'embeddings' }),
      row({ costMicroUsd: 0, createdAt: new Date('2026-09-02T00:00:00.000Z'), totalTokens: 0, isByok: true, apiType: 'embeddings' }),
    ])

    const result = await auditUnknownUsageCosts({ before, limit: 10, since }, { loadCandidates })

    expect(loadCandidates).toHaveBeenCalledWith({ before, limit: 11, since })
    expect(result.unknown_cost).toEqual({
      records: 2,
      reasons: [
        { action: 'obtain_provider_usage_evidence_or_wait_for_budget_window', count: 1, reason: 'byok_embedding' },
        { action: 'review_provider_evidence_without_inventing_cost', count: 1, reason: 'responses_usage_unavailable' },
      ],
    })
    expect(result.historical_false_zero_candidates).toMatchObject({
      records: 2,
      with_observed_tokens: 1,
      without_observed_tokens: 1,
    })
    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain('private upstream error')
    expect(serialized).not.toContain('user-')
    expect(serialized).not.toContain('key-')
    expect(result.safety).toEqual({ identifiers_included: false, mutation_performed: false, raw_errors_included: false })
  })

  it('caps loaded rows and reports truncation', async () => {
    const loadCandidates = vi.fn().mockResolvedValue(Array.from({ length: 3 }, () => row({ costMicroUsd: null })))
    const result = await auditUnknownUsageCosts({ before, limit: 2, since }, { loadCandidates })
    expect(result.scanned_records).toBe(2)
    expect(result.truncated).toBe(true)
  })

  it('rejects an invalid time window before loading data', async () => {
    const loadCandidates = vi.fn()
    await expect(auditUnknownUsageCosts({ before, since: before }, { loadCandidates })).rejects.toThrow('valid, increasing time window')
    expect(loadCandidates).not.toHaveBeenCalled()
  })
})

function row(overrides: Partial<{
  apiType: string
  costMicroUsd: number | null
  createdAt: Date
  errorMessage: string | null
  isByok: boolean
  nativeInstanceId: string | null
  streamAccountingState: string | null
  streamed: boolean
  totalTokens: number
}> = {}) {
  return {
    apiType: 'completions',
    costMicroUsd: null,
    createdAt: new Date('2026-09-10T00:00:00.000Z'),
    errorMessage: null,
    isByok: false,
    nativeInstanceId: null,
    streamAccountingState: null,
    streamed: false,
    totalTokens: 0,
    ...overrides,
  }
}
