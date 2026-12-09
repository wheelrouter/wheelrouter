import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const directories: string[] = []
afterEach(() => directories.splice(0).forEach(path => rmSync(path, { force: true, recursive: true })))

describe('unknown-cost repair-plan CLI', () => {
  it('reads an explicitly named pinned audit and emits no raw evidence or identifiers', () => {
    const directory = mkdtempSync(join(tmpdir(), 'unknown-cost-plan-'))
    directories.push(directory)
    const file = join(directory, 'audit.json')
    const raw = JSON.stringify({
      object: 'usage_unknown_cost_audit', schema: 'wheelrouter.usage-unknown-cost-audit.v1', ledger: { mode: 'legacy' },
      window: { before: '2026-09-22T00:00:00.000Z', since: '2026-09-21T00:00:00.000Z' }, scanned_records: 1, truncated: false,
      unknown_cost: { records: 1, reasons: [{ action: 'review_provider_evidence_without_inventing_cost', count: 1, reason: 'responses_usage_unavailable' }] },
      historical_false_zero_candidates: { cutoff: '2026-09-13T00:00:00.000Z', records: 0, with_observed_tokens: 0, without_observed_tokens: 0, action: 'manual_evidence_review_never_reclassify_without_proof' },
      safety: { identifiers_included: false, mutation_performed: false, raw_errors_included: false },
    })
    writeFileSync(file, raw, { mode: 0o600 })
    const env = { ...process.env }
    for (const key of Object.keys(env)) if (key.startsWith('SUB2API_MANAGED_')) delete env[key]
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/build-usage-unknown-cost-repair-plan.ts', `--evidence-file=${file}`, `--evidence-sha256=${createHash('sha256').update(raw).digest('hex')}`], { encoding: 'utf8', env })
    expect(result.status).toBe(0)
    const report = JSON.parse(result.stdout)
    expect(report).toMatchObject({ object: 'usage_unknown_cost_repair_plan', evidence: { ledger: { mode: 'legacy' } }, safety: { mutation_authorized: false, mutation_performed: false } })
    expect(result.stdout).not.toContain(file)
    expect(result.stdout).not.toContain('review_provider_evidence_without_inventing_cost')
  })

  it('fails closed on an unpinned file', () => {
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/build-usage-unknown-cost-repair-plan.ts', '--evidence-file=/does/not/matter'], { encoding: 'utf8' })
    expect(result.status).not.toBe(0)
    expect(JSON.parse(result.stdout)).toEqual({ object: 'usage_unknown_cost_repair_plan_check', valid: false, blocker: 'unknown_cost_repair_arguments_required' })
    expect(result.stderr).toBe('')
    expect(result.stdout).not.toContain('/does/not/matter')
  })

  it('rejects oversized evidence before reading it and does not expose its path', () => {
    const directory = mkdtempSync(join(tmpdir(), 'unknown-cost-plan-large-'))
    directories.push(directory)
    const file = join(directory, 'private-audit.json')
    writeFileSync(file, 'x'.repeat(256 * 1024 + 1), { mode: 0o600 })
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/build-usage-unknown-cost-repair-plan.ts', `--evidence-file=${file}`, `--evidence-sha256=${'a'.repeat(64)}`], { encoding: 'utf8' })
    expect(result.status).not.toBe(0)
    expect(JSON.parse(result.stdout)).toEqual({ object: 'usage_unknown_cost_repair_plan_check', valid: false, blocker: 'unknown_cost_repair_evidence_file_invalid' })
    expect(result.stderr).toBe('')
    expect(result.stdout).not.toContain(file)
  })
})
