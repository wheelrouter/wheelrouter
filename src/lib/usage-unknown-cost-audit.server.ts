import { createHash } from 'node:crypto'

import { and, asc, eq, gte, isNull, lt, or } from 'drizzle-orm'

import { db } from '#/db'
import { usageEvent } from '#/db/schema'
import { currentUsageLedgerScope } from './usage-ledger-scope.server'
import { readManagedCoreConfig } from './sub2api-managed-client.server'

export const HISTORICAL_BYOK_EMBEDDING_CUTOFF = new Date('2026-09-13T00:00:00.000Z')
const MAX_AUDIT_ROWS = 5_000

type UnknownCostAuditRow = {
  apiType: string
  costMicroUsd: number | null
  createdAt: Date
  errorMessage: string | null
  isByok: boolean
  nativeInstanceId: string | null
  streamAccountingState: string | null
  streamed: boolean
  totalTokens: number
}

type LoadCandidates = (input: {
  before: Date
  limit: number
  since: Date
}) => Promise<UnknownCostAuditRow[]>

type UnknownReason =
  | 'byok_embedding'
  | 'managed_native_receipt_pending'
  | 'responses_provider_failure'
  | 'responses_usage_unavailable'
  | 'stream_pending'
  | 'stream_quarantined'
  | 'unclassified'

export type UnknownCostAuditLedgerScope =
  | { mode: 'legacy' }
  | { mode: 'managed'; scope_sha256: string }

const UNKNOWN_REASONS: ReadonlyArray<UnknownReason> = [
  'byok_embedding',
  'stream_pending',
  'stream_quarantined',
  'responses_usage_unavailable',
  'responses_provider_failure',
  'managed_native_receipt_pending',
  'unclassified',
]

const ACTIONS: Record<UnknownReason, string> = {
  byok_embedding: 'obtain_provider_usage_evidence_or_wait_for_budget_window',
  managed_native_receipt_pending: 'use_managed_reconciliation_audit',
  responses_provider_failure: 'review_provider_evidence_without_replaying_inference',
  responses_usage_unavailable: 'review_provider_evidence_without_inventing_cost',
  stream_pending: 'use_stream_accounting_audit',
  stream_quarantined: 'manual_financial_review',
  unclassified: 'manual_schema_and_evidence_review',
}

/** Read-only, bounded operator inventory. It deliberately returns aggregates,
 * never usage IDs, owners, Keys, provider request/receipt IDs, or raw errors. */
export async function auditUnknownUsageCosts(input: {
  before: Date
  limit?: number
  since: Date
}, dependencies: { loadCandidates?: LoadCandidates } = {}) {
  assertWindow(input.since, input.before)
  const limit = Math.max(1, Math.min(MAX_AUDIT_ROWS, Math.floor(input.limit ?? 1_000)))
  const loaded = await (dependencies.loadCandidates ?? defaultLoadCandidates)({
    before: input.before,
    limit: limit + 1,
    since: input.since,
  })
  const truncated = loaded.length > limit
  const rows = loaded.slice(0, limit)
  const unknownCounts = Object.fromEntries(UNKNOWN_REASONS.map(reason => [reason, 0])) as Record<UnknownReason, number>
  let historicalWithObservedTokens = 0
  let historicalWithoutObservedTokens = 0

  for (const row of rows) {
    if (row.costMicroUsd === null) {
      unknownCounts[classifyUnknown(row)] += 1
      continue
    }
    if (isHistoricalFalseZeroCandidate(row)) {
      if (row.totalTokens > 0) historicalWithObservedTokens += 1
      else historicalWithoutObservedTokens += 1
    }
  }

  const unknown = UNKNOWN_REASONS
    .filter(reason => unknownCounts[reason] > 0)
    .map(reason => ({ action: ACTIONS[reason], count: unknownCounts[reason], reason }))

  return {
    object: 'usage_unknown_cost_audit',
    schema: 'wheelrouter.usage-unknown-cost-audit.v1',
    ledger: currentUnknownCostAuditLedgerScope(),
    window: { before: input.before.toISOString(), since: input.since.toISOString() },
    scanned_records: rows.length,
    truncated,
    unknown_cost: {
      records: unknown.reduce((sum, item) => sum + item.count, 0),
      reasons: unknown,
    },
    historical_false_zero_candidates: {
      cutoff: HISTORICAL_BYOK_EMBEDDING_CUTOFF.toISOString(),
      records: historicalWithObservedTokens + historicalWithoutObservedTokens,
      with_observed_tokens: historicalWithObservedTokens,
      without_observed_tokens: historicalWithoutObservedTokens,
      action: 'manual_evidence_review_never_reclassify_without_proof',
    },
    safety: {
      identifiers_included: false,
      mutation_performed: false,
      raw_errors_included: false,
    },
  }
}

/** Safe, non-identifying binding for the exact ledger selected by the
 * operator's current managed-core configuration. */
export function currentUnknownCostAuditLedgerScope(): UnknownCostAuditLedgerScope {
  const config = readManagedCoreConfig()
  return config
    ? {
        mode: 'managed',
        scope_sha256: createHash('sha256')
          .update(JSON.stringify({ environment: config.environment, instance_id: config.instanceId, origin: config.origin }))
          .digest('hex'),
      }
    : { mode: 'legacy' }
}

function assertWindow(since: Date, before: Date) {
  if (!Number.isFinite(since.getTime()) || !Number.isFinite(before.getTime()) || since >= before) {
    throw new Error('Unknown-cost audit requires a valid, increasing time window.')
  }
}

function classifyUnknown(row: UnknownCostAuditRow): UnknownReason {
  if (row.isByok && row.apiType === 'embeddings') return 'byok_embedding'
  if (row.nativeInstanceId && row.streamAccountingState === 'pending' && row.errorMessage === 'native_receipt_pending') {
    return 'managed_native_receipt_pending'
  }
  if (row.streamed && row.streamAccountingState === 'pending') return 'stream_pending'
  if (row.streamed && row.streamAccountingState === 'quarantined') return 'stream_quarantined'
  if (row.apiType === 'completions' && row.errorMessage === 'response_usage_unavailable') return 'responses_usage_unavailable'
  if (row.apiType === 'completions' && row.errorMessage === 'response_provider_failure') return 'responses_provider_failure'
  return 'unclassified'
}

function isHistoricalFalseZeroCandidate(row: UnknownCostAuditRow) {
  return row.costMicroUsd === 0 && row.isByok && row.apiType === 'embeddings' && row.createdAt < HISTORICAL_BYOK_EMBEDDING_CUTOFF
}

async function defaultLoadCandidates(input: { before: Date; limit: number; since: Date }) {
  return db.select({
    apiType: usageEvent.apiType,
    costMicroUsd: usageEvent.costMicroUsd,
    createdAt: usageEvent.createdAt,
    errorMessage: usageEvent.errorMessage,
    isByok: usageEvent.isByok,
    nativeInstanceId: usageEvent.nativeInstanceId,
    streamAccountingState: usageEvent.streamAccountingState,
    streamed: usageEvent.streamed,
    totalTokens: usageEvent.totalTokens,
  }).from(usageEvent).where(and(
    currentUsageLedgerScope(),
    gte(usageEvent.createdAt, input.since),
    lt(usageEvent.createdAt, input.before),
    or(
      isNull(usageEvent.costMicroUsd),
      and(
        eq(usageEvent.costMicroUsd, 0),
        eq(usageEvent.isByok, true),
        eq(usageEvent.apiType, 'embeddings'),
        lt(usageEvent.createdAt, HISTORICAL_BYOK_EMBEDDING_CUTOFF),
      ),
    ),
  )).orderBy(asc(usageEvent.createdAt)).limit(input.limit)
}
