import { beforeEach, describe, expect, it, vi } from 'vitest'

const database = vi.hoisted(() => ({
  values: vi.fn(),
  where: vi.fn(),
  select: vi.fn(),
}))
vi.mock('#/db', () => ({
  db: {
    insert: () => ({ values: database.values }),
    select: database.select,
  },
}))

vi.mock('#/lib/session.server', () => ({ readCurrentSession: vi.fn() }))

import {
  formatGenerationMetadata,
  formatUsageCsvRows,
  getApiKeySpendLimit,
  getUsageQuotaForUser,
  getUsageSummaryForUser,
  logUsageEvent,
  type GenerationUsageRow,
} from '#/lib/usage.server'

const generation: GenerationUsageRow = {
  id: 'generation-unknown', appId: null, appCategories: null, appTitle: null,
  appUrl: null, apiType: 'embeddings', cacheDiscountMicroUsd: 0, cachedTokens: 0,
  cacheWriteTokens: 0, completionTokens: 0, costMicroUsd: null,
  createdAt: new Date('2026-09-12T00:00:00Z'), errorMessage: null,
  finishReason: null, latencyMs: 20, model: 'openai/text-embedding-3-small',
  promptTokens: 12, provider: 'openai', providerRequestId: 'upstream-123',
  responseCacheSourceId: null, byokCredentialId: 'byok-123', isByok: true,
  generationName: null, parentSpanId: null, sessionId: null, spanName: null,
  statusCode: '200', streamed: false, traceId: null, traceName: null, totalTokens: 12,
}

beforeEach(() => {
  vi.clearAllMocks()
  database.select.mockImplementation(() => ({ from: () => ({ where: database.where }) }))
  database.values.mockResolvedValue(undefined)
})

describe('unknown usage cost boundaries', () => {
  it.each(['pending', 'quarantined'] as const)('preserves unknown stream cost in %s accounting', async (state) => {
    await logUsageEvent({
      userId: 'user-1', model: 'openai/gpt-4.1-mini', provider: 'openai',
      statusCode: 499, costMicroUsd: null, streamed: true, streamAccountingState: state,
    })
    expect(database.values).toHaveBeenCalledWith(expect.objectContaining({ costMicroUsd: null, streamAccountingState: state }))
  })

  it.each([
    { streamed: true, streamAccountingState: null },
    { streamed: true, streamAccountingState: 'finalized' as const },
    { streamed: false, streamAccountingState: 'pending' as const },
  ])('rejects unknown stream cost without an unresolved streaming state: %j', async (scope) => {
    await expect(logUsageEvent({ ...scope, userId: 'user-1', model: 'openai/gpt-4.1-mini', provider: 'openai', statusCode: 200, costMicroUsd: null })).rejects.toThrow(/Unknown cost/)
    expect(database.values).not.toHaveBeenCalled()
  })

  it('persists null cost without discarding known usage and upstream identity', async () => {
    await logUsageEvent({
      id: generation.id, userId: 'user-1', apiType: 'embeddings', isByok: true,
      model: generation.model, provider: generation.provider, statusCode: 200,
      costMicroUsd: null, promptTokens: 12, providerRequestId: 'upstream-123',
    })
    expect(database.values).toHaveBeenCalledWith(expect.objectContaining({
      id: generation.id, costMicroUsd: null, promptTokens: 12,
      totalTokens: 12, providerRequestId: 'upstream-123',
    }))
  })

  it.each([
    { isByok: false, apiType: 'embeddings' as const },
    { isByok: true, apiType: 'completions' as const },
  ])('rejects unknown cost outside the BYOK embeddings boundary: %j', async (scope) => {
    await expect(logUsageEvent({
      ...scope, userId: 'user-1', model: generation.model, provider: 'openai',
      statusCode: 200, costMicroUsd: null,
    })).rejects.toThrow(/Unknown cost/)
    expect(database.values).not.toHaveBeenCalled()
  })

  it.each(['response_usage_unavailable', 'response_provider_failure'])('persists unknown native Responses cost with explicit evidence reason: %s', async (errorMessage) => {
    await logUsageEvent({
      userId: 'user-1', apiType: 'completions', model: 'openai/gpt-4.1-mini',
      provider: 'openai', statusCode: 200, costMicroUsd: null, errorMessage,
    })
    expect(database.values).toHaveBeenCalledWith(expect.objectContaining({ costMicroUsd: null, errorMessage }))
  })

  it('preserves the omitted-cost legacy default', async () => {
    await logUsageEvent({ userId: 'user-1', model: 'model', provider: 'openai', statusCode: 400 })
    expect(database.values).toHaveBeenCalledWith(expect.objectContaining({ costMicroUsd: 0 }))
  })

  it('persists inference billing attempt attribution', async () => {
    await logUsageEvent({
      userId: 'user-1', model: 'model', provider: 'openai', statusCode: 200,
      inferenceBillingAttemptId: 'attempt-1',
    })
    expect(database.values).toHaveBeenCalledWith(expect.objectContaining({
      inferenceBillingAttemptId: 'attempt-1',
    }))
  })

  it('projects unknown metadata as null and established zero as zero', () => {
    expect(formatGenerationMetadata(generation).data).toMatchObject({
      id: generation.id, total_cost: null, total_cost_micro_usd: null,
      usage: null, tokens_prompt: 12, upstream_id: 'upstream-123',
    })
    expect(formatGenerationMetadata({ ...generation, costMicroUsd: 0 }).data.total_cost).toBe(0)
  })

  it('exports unknown cost as an empty cell, preserving known tokens and provider ID', () => {
    const csv = formatUsageCsvRows([{
      ...generation, apiKeyName: null, workspaceId: null, workspaceName: null, workspaceSlug: null,
    }])
    const [header, row] = csv.split('\n').map((line) => line.split(','))
    expect(row[header.indexOf('cost_micro_usd')]).toBe('')
    expect(row[header.indexOf('prompt_tokens')]).toBe('12')
    expect(row[header.indexOf('provider_request_id')]).toBe('upstream-123')
  })

  it('does not authorize a capped key when included usage has unknown cost', async () => {
    database.where.mockResolvedValue([{ costMicroUsd: 5, unknownCostRequests: 1 }])
    expect(await getApiKeySpendLimit('key', 100)).toMatchObject({
      allowed: false, remainingMicroUsd: 0, unknownCostRequests: 1,
    })
  })

  it('allows a key with no spend cap while reporting its unknown cost', async () => {
    database.where.mockResolvedValue([{ costMicroUsd: 5, unknownCostRequests: 1 }])
    expect(await getApiKeySpendLimit('key')).toMatchObject({ allowed: true, unknownCostRequests: 1 })
  })

  it('fails closed for free quota with unresolved costs', async () => {
    database.where.mockResolvedValueOnce([{ requests: 0 }])
      .mockResolvedValueOnce([{ costMicroUsd: 0, unknownCostRequests: 1 }])
    expect(await getUsageQuotaForUser('user-1')).toMatchObject({
      allowed: false, monthlyCostRemainingMicroUsd: 0, unknownCostRequests: 1,
    })
  })

  it('reports incomplete totals alongside the known subtotal', async () => {
    database.where.mockResolvedValue([{ totalCostMicroUsd: 5, unknownCostRequests: 1, requests: 2, totalTokens: 30 }])
    expect(await getUsageSummaryForUser('user-1')).toMatchObject({
      totalCostMicroUsd30d: 5, unknownCostRequests: 1, requests30d: 2, totalTokens30d: 30,
    })
  })
})
