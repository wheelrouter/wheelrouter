import { createHash } from 'node:crypto'

import type { UnknownCostAuditLedgerScope } from './usage-unknown-cost-audit.server'

export const MAX_UNKNOWN_COST_REPAIR_EVIDENCE_BYTES = 256 * 1024
const SHA256 = /^[a-f0-9]{64}$/
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
const SECRET_FIELD = /(authorization|bearer|cookie|credential|password|plaintext|private.?key|request.?id|receipt.?id|secret|session.?token|user.?id|api.?key)/i

const REASONS = [
  'byok_embedding',
  'stream_pending',
  'stream_quarantined',
  'responses_usage_unavailable',
  'responses_provider_failure',
  'managed_native_receipt_pending',
  'unclassified',
] as const

type Reason = (typeof REASONS)[number]

const PROPOSALS: Record<Reason, { action: string; required_evidence: string }> = {
  byok_embedding: { action: 'review_provider_usage_evidence', required_evidence: 'provider_usage_evidence' },
  managed_native_receipt_pending: { action: 'run_managed_reconciliation_audit', required_evidence: 'managed_reconciliation_evidence' },
  responses_provider_failure: { action: 'review_provider_failure_evidence', required_evidence: 'provider_failure_evidence' },
  responses_usage_unavailable: { action: 'review_provider_usage_evidence', required_evidence: 'provider_usage_evidence' },
  stream_pending: { action: 'run_stream_accounting_audit', required_evidence: 'stream_accounting_evidence' },
  stream_quarantined: { action: 'manual_financial_review', required_evidence: 'approved_financial_evidence' },
  unclassified: { action: 'manual_schema_and_evidence_review', required_evidence: 'approved_classification_evidence' },
}

export function buildUnknownCostRepairPlan(input: {
  evidenceRaw: string
  evidenceSha256: string
  expectedLedger: UnknownCostAuditLedgerScope
}) {
  if (!SHA256.test(input.evidenceSha256)) throw new Error('unknown_cost_repair_evidence_checksum_invalid')
  if (!input.evidenceRaw || Buffer.byteLength(input.evidenceRaw, 'utf8') > MAX_UNKNOWN_COST_REPAIR_EVIDENCE_BYTES) {
    throw new Error('unknown_cost_repair_evidence_invalid')
  }
  const actualSha256 = sha256(input.evidenceRaw)
  if (actualSha256 !== input.evidenceSha256) throw new Error('unknown_cost_repair_evidence_checksum_mismatch')

  let value: unknown
  try { value = JSON.parse(input.evidenceRaw) } catch { throw new Error('unknown_cost_repair_evidence_invalid') }
  rejectSensitiveFields(value)
  const evidence = parseEvidence(value)
  if (JSON.stringify(evidence.ledger) !== JSON.stringify(input.expectedLedger)) {
    throw new Error('unknown_cost_repair_ledger_scope_mismatch')
  }

  return {
    object: 'usage_unknown_cost_repair_plan',
    schema: 'wheelrouter.usage-unknown-cost-repair-plan.v1',
    evidence: {
      content_sha256: actualSha256,
      schema: evidence.schema,
      ledger: evidence.ledger,
      window: evidence.window,
      scanned_records: evidence.scanned_records,
      truncated: evidence.truncated,
    },
    proposal: {
      unknown_cost: evidence.unknown_cost.reasons.map(item => ({
        action: PROPOSALS[item.reason].action,
        records: item.count,
        reason: item.reason,
        required_evidence: PROPOSALS[item.reason].required_evidence,
      })),
      historical_false_zero_candidates: {
        records: evidence.historical_false_zero_candidates.records,
        with_observed_tokens: evidence.historical_false_zero_candidates.with_observed_tokens,
        without_observed_tokens: evidence.historical_false_zero_candidates.without_observed_tokens,
        action: 'manual_evidence_review',
        required_evidence: 'provider_usage_and_pricing_evidence',
      },
      requires_additional_inventory: evidence.truncated,
    },
    safety: {
      aggregate_only: true,
      identifiers_included: false,
      mutation_authorized: false,
      mutation_performed: false,
      raw_evidence_included: false,
      raw_errors_included: false,
    },
  }
}

function parseEvidence(value: unknown) {
  const record = strictRecord(value, ['object', 'schema', 'ledger', 'window', 'scanned_records', 'truncated', 'unknown_cost', 'historical_false_zero_candidates', 'safety'])
  if (record.object !== 'usage_unknown_cost_audit' || record.schema !== 'wheelrouter.usage-unknown-cost-audit.v1') fail()
  const ledgerRecord = strictRecord(record.ledger, recordHasMode(record.ledger, 'managed') ? ['mode', 'scope_sha256'] : ['mode'])
  let ledger: UnknownCostAuditLedgerScope
  if (ledgerRecord.mode === 'legacy') ledger = { mode: 'legacy' }
  else if (ledgerRecord.mode === 'managed' && typeof ledgerRecord.scope_sha256 === 'string' && SHA256.test(ledgerRecord.scope_sha256)) ledger = { mode: 'managed', scope_sha256: ledgerRecord.scope_sha256 }
  else fail()

  const window = strictRecord(record.window, ['before', 'since'])
  const before = iso(window.before); const since = iso(window.since)
  if (since >= before || Date.parse(before) - Date.parse(since) > 366 * 86_400_000) fail()
  const scannedRecords = nonNegativeInteger(record.scanned_records)
  if (scannedRecords > 5_000 || typeof record.truncated !== 'boolean') fail()

  const unknown = strictRecord(record.unknown_cost, ['records', 'reasons'])
  const unknownRecords = nonNegativeInteger(unknown.records)
  if (!Array.isArray(unknown.reasons) || unknown.reasons.length > REASONS.length) fail()
  const seen = new Set<Reason>()
  const reasons = unknown.reasons.map(item => {
    const reasonRecord = strictRecord(item, ['action', 'count', 'reason'])
    if (typeof reasonRecord.reason !== 'string' || !REASONS.includes(reasonRecord.reason as Reason) || seen.has(reasonRecord.reason as Reason)) fail()
    if (typeof reasonRecord.action !== 'string' || !/^[a-z_]+$/.test(reasonRecord.action)) fail()
    const reason = reasonRecord.reason as Reason; seen.add(reason)
    return { count: positiveInteger(reasonRecord.count), reason }
  })
  if (reasons.reduce((sum, item) => sum + item.count, 0) !== unknownRecords) fail()

  const historical = strictRecord(record.historical_false_zero_candidates, ['cutoff', 'records', 'with_observed_tokens', 'without_observed_tokens', 'action'])
  iso(historical.cutoff)
  if (typeof historical.action !== 'string') fail()
  const historicalRecords = nonNegativeInteger(historical.records)
  const withTokens = nonNegativeInteger(historical.with_observed_tokens)
  const withoutTokens = nonNegativeInteger(historical.without_observed_tokens)
  if (withTokens + withoutTokens !== historicalRecords || unknownRecords + historicalRecords !== scannedRecords) fail()

  const safety = strictRecord(record.safety, ['identifiers_included', 'mutation_performed', 'raw_errors_included'])
  if (safety.identifiers_included !== false || safety.mutation_performed !== false || safety.raw_errors_included !== false) {
    throw new Error('unknown_cost_repair_evidence_not_safe')
  }
  return {
    schema: record.schema as 'wheelrouter.usage-unknown-cost-audit.v1', ledger,
    window: { before, since }, scanned_records: scannedRecords, truncated: record.truncated,
    unknown_cost: { records: unknownRecords, reasons },
    historical_false_zero_candidates: { records: historicalRecords, with_observed_tokens: withTokens, without_observed_tokens: withoutTokens },
  }
}

function strictRecord(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail()
  const record = value as Record<string, unknown>
  if (Object.keys(record).length !== keys.length || Object.keys(record).some(key => !keys.includes(key))) fail()
  return record
}
function recordHasMode(value: unknown, mode: string) { return !!value && typeof value === 'object' && !Array.isArray(value) && (value as Record<string, unknown>).mode === mode }
function nonNegativeInteger(value: unknown) { if (!Number.isSafeInteger(value) || (value as number) < 0) fail(); return value as number }
function positiveInteger(value: unknown) { const result = nonNegativeInteger(value); if (result === 0) fail(); return result }
function iso(value: unknown) { if (typeof value !== 'string' || !ISO_INSTANT.test(value) || new Date(value).toISOString() !== value) fail(); return value }
function rejectSensitiveFields(value: unknown): void {
  if (!value || typeof value !== 'object') return
  if (Array.isArray(value)) { value.forEach(rejectSensitiveFields); return }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_FIELD.test(key)) throw new Error('unknown_cost_repair_evidence_sensitive')
    rejectSensitiveFields(child)
  }
}
function fail(): never { throw new Error('unknown_cost_repair_evidence_invalid') }
function sha256(value: string) { return createHash('sha256').update(value).digest('hex') }
