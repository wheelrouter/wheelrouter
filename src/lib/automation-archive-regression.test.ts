import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../..', import.meta.url))
const temporaryDirectories: string[] = []
const base = '.artifacts/automation/openrouter-operator-'
function fixture(status: 'pending' | 'completed') {
  const cwd = mkdtempSync(join(tmpdir(), 'agw-archive-test-'))
  temporaryDirectories.push(cwd)
  mkdirSync(join(cwd, '.artifacts/automation'), { recursive: true })
  const items = Array.from({ length: 52 }, (_, index) => ({
    object: 'automation_operator_execution_status_override_item', pack_rank: index + 1,
    dispatch_id: `fixture-${index + 1}`, receipt_status: status,
    evidence_href: 'fixture://controlled-test-only', verification_command: 'fixture-check',
    completed_at: status === 'completed' ? '2026-09-16T00:00:00.000Z' : null,
    completion_note: status === 'completed' ? 'Synthetic fixture only' : null,
  }))
  const write = (suffix: string, content: unknown) => writeFileSync(join(cwd, `${base}${suffix}.json`), JSON.stringify(content))
  const read = (suffix: string) => JSON.parse(readFileSync(join(cwd, `${base}${suffix}.json`), 'utf8'))
  write('execution-receipt', { receipt_items: items })
  write('ready-pack', { pack_items: items })
  write('execution-status-overrides', {
    object: 'automation_operator_execution_status_overrides', automation_id: 'openrouter', cadence: 'FREQ=MINUTELY;INTERVAL=15',
    artifact_paths: {
      json: `${base}execution-status-overrides.json`, markdown: `${base}execution-status-overrides.md`, csv: `${base}execution-status-overrides.csv`,
      source_execution_receipt: `${base}execution-receipt.json`, source_ready_pack: `${base}ready-pack.json`,
    }, override_items: items,
    summary: { override_items: 52, pending_items: status === 'pending' ? 52 : 0, completed_items: status === 'completed' ? 52 : 0, failed_items: 0, blocked_items: 0 },
  })
  const run = (name: string) => spawnSync(process.execPath, [join(root, 'node_modules/tsx/dist/cli.mjs'), join(root, `scripts/check-automation-${name}.ts`)], { cwd, encoding: 'utf8', timeout: 10_000 })
  return { write, read, run, items, readBriefMarkdown: () => readFileSync(join(cwd, `${base}execution-status-overrides-brief.md`), 'utf8') }
}
afterEach(() => { for (const dir of temporaryDirectories.splice(0)) rmSync(dir, { recursive: true, force: true }) })

describe('automation execution archive evidence', () => {
  it('retains all 52 actions and never calls pending receipts completed evidence', () => {
    const f = fixture('pending')
    expect(f.run('execution-status-overrides').status).toBe(0)
    expect(f.read('execution-status-overrides-brief').next_actions).toHaveLength(52)
    expect(f.readBriefMarkdown()).not.toMatch(/[ \t]+$/m)
    expect(f.run('execution-archive').status).toBe(1)
    const report = f.read('execution-archive-report')
    expect(report.failures).toContain('archive_all_completed')
    expect(report.failures).toContain('archive_completed_evidence_present')
    expect(report.failures).not.toContain('archive_matches_brief_actions')
    expect(report.next_heartbeat_input.next_full_slice).not.toContain('Use this archive as completed evidence')
    expect(report.summary.pending_items).toBe(52)
  })
  it('allows all 52 evidenced fixture completions to pass without truncation', () => {
    const f = fixture('completed')
    expect(f.run('execution-status-overrides').status).toBe(0)
    expect(f.run('execution-archive').status).toBe(0)
    expect(f.read('execution-archive-report').failures).toEqual([])
    expect(f.read('execution-archive').archive_records).toHaveLength(52)
  })
  it('keeps completed records with missing evidence failed and requests verification', () => {
    const f = fixture('completed')
    f.items[51].evidence_href = ''
    f.write('execution-receipt', { receipt_items: f.items })
    const overrides = f.read('execution-status-overrides')
    overrides.override_items = f.items
    f.write('execution-status-overrides', overrides)
    expect(f.run('execution-status-overrides').status).toBe(1)
    expect(f.run('execution-archive').status).toBe(1)
    const report = f.read('execution-archive-report')
    expect(report.failures).toContain('archive_completed_evidence_present')
    expect(report.next_heartbeat_input.next_full_slice).not.toContain('Use this archive as completed evidence')
  })
})
